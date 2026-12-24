using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace PlexRemote.Api.Keyboard;

public sealed class KeyboardException(string message) : Exception(message);

/// <summary>
/// Envoie une touche à la fenêtre au premier plan (SendInput). Windows ne livre les touches simulées qu'au bureau de la
/// session du processus : l'application doit tourner dans la session qui affiche Plex HTPC (compte de la télé, tâche planifiée).
/// Sert aux raccourcis de Plex HTPC que Companion ne relaie pas (inputmaps/keyboard.json : B, H, M, I).
/// </summary>
[SupportedOSPlatform("windows")]
public static partial class KeyboardSender
{
    private const string PlexProcess = "Plex HTPC";
    private const uint InputKeyboard = 1;
    private const uint KeyUp = 0x0002;
    private const uint MapVkToVsc = 0;

    /// <summary>Vrai si le processus tourne dans la session affichée à l'écran (console) : seules ses touches y arrivent.</summary>
    public static bool Available
    {
        get
        {
            var console = WTSGetActiveConsoleSessionId();
            return console != 0xFFFFFFFF && ProcessIdToSessionId((uint)Environment.ProcessId, out var session) && session == console;
        }
    }

    public static void Press(char key)
    {
        if (!Available)
        {
            throw new KeyboardException(Texts.T("Touches indisponibles : la télécommande ne tourne pas dans la session affichée à l'écran.", "Keys unavailable: the remote is not running in the session shown on the screen."));
        }

        var foreground = ForegroundProcessName();
        if (!string.Equals(foreground, PlexProcess, StringComparison.OrdinalIgnoreCase))
        {
            throw new KeyboardException(Texts.T($"Plex HTPC n'est pas au premier plan ({foreground ?? "aucune fenêtre"}).", $"Plex HTPC is not in the foreground ({foreground ?? "no window"})."));
        }

        var vk = (ushort)char.ToUpperInvariant(key);
        var scan = (ushort)MapVirtualKeyW(vk, MapVkToVsc);
        Input[] inputs =
        [
            new() { Type = InputKeyboard, Keyboard = new() { VirtualKey = vk, ScanCode = scan } },
            new() { Type = InputKeyboard, Keyboard = new() { VirtualKey = vk, ScanCode = scan, Flags = KeyUp } },
        ];

        if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<Input>()) != inputs.Length)
        {
            // Bureau verrouillé ou fenêtre élevée (UIPI) : la touche est refusée.
            var error = Marshal.GetLastPInvokeError();
            throw new KeyboardException(Texts.T($"Touche refusée par Windows (session verrouillée ?), code {error}.", $"Key refused by Windows (locked session?), code {error}."));
        }
    }

    private static string? ForegroundProcessName()
    {
        var window = GetForegroundWindow();
        if (window == 0 || GetWindowThreadProcessId(window, out var pid) == 0)
        {
            return null;
        }

        try
        {
            using var process = Process.GetProcessById((int)pid);
            return process.ProcessName;
        }
        catch (ArgumentException)
        {
            return null;
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Input
    {
        public uint Type;
        public InputUnion Union;

        public KeyboardInput Keyboard
        {
            readonly get => Union.Keyboard;
            set => Union.Keyboard = value;
        }
    }

    // Union de MOUSEINPUT (la plus grande), KEYBDINPUT et HARDWAREINPUT : la taille de INPUT doit être exacte.
    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)] public MouseInput Mouse;
        [FieldOffset(0)] public KeyboardInput Keyboard;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput
    {
        public int Dx;
        public int Dy;
        public uint MouseData;
        public uint Flags;
        public uint Time;
        public nint ExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KeyboardInput
    {
        public ushort VirtualKey;
        public ushort ScanCode;
        public uint Flags;
        public uint Time;
        public nint ExtraInfo;
    }

    [LibraryImport("user32.dll", SetLastError = true)]
    private static partial uint SendInput(uint count, [In] Input[] inputs, int size);

    [LibraryImport("user32.dll")]
    private static partial uint MapVirtualKeyW(uint code, uint mapType);

    [LibraryImport("user32.dll")]
    private static partial nint GetForegroundWindow();

    [LibraryImport("user32.dll")]
    private static partial uint GetWindowThreadProcessId(nint window, out uint processId);

    [LibraryImport("kernel32.dll")]
    private static partial uint WTSGetActiveConsoleSessionId();

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool ProcessIdToSessionId(uint processId, out uint sessionId);
}
