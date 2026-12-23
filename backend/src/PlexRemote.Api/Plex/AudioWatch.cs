using Microsoft.Win32;

namespace PlexRemote.Api.Plex;

/// <summary>
/// Repère la perte de la sortie audio pendant un média. Ampli Denon en veille (ou éteint) : sa sortie HDMI disparaît de
/// Windows, mpv (Plex HTPC) échoue à la rouvrir (« Could not open/initialize audio device -> no sound ») et désactive la piste
/// audio jusqu'au prochain chargement du média ; rallumer l'ampli ne la réactive pas. Constaté le 2026-12-08 : film en pause
/// le matin, ampli en veille, reprise le soir sans son. Lecture après une perte : la télécommande recharge le média.
/// </summary>
public sealed class AudioWatch
{
    private const string RenderKey = @"SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\Render";

    private readonly Lock _gate = new();
    private string? _ratingKey;
    private HashSet<string>? _outputs;
    private bool _lost;

    /// <summary>Relevé périodique (<see cref="ProgressReporter"/>) : média en cours (null si aucun).</summary>
    public void Observe(string? ratingKey)
    {
        var outputs = ratingKey is null ? null : ActiveOutputs();
        lock (_gate)
        {
            if (ratingKey != _ratingKey)
            {
                (_ratingKey, _outputs, _lost) = (ratingKey, outputs, false);
            }
            else if (outputs is not null && _outputs is not null && !outputs.SetEquals(_outputs))
            {
                _lost = true;
            }
        }
    }

    /// <summary>Sorties audio de Windows changées depuis le chargement de ce média : son probablement perdu.</summary>
    public bool IsLost(string ratingKey)
    {
        lock (_gate)
        {
            return _lost && _ratingKey == ratingKey;
        }
    }

    /// <summary>Média rechargé : nouvelle référence au prochain relevé.</summary>
    public void Reset()
    {
        lock (_gate)
        {
            (_ratingKey, _outputs, _lost) = (null, null, false);
        }
    }

    /// <summary>Identifiants des sorties audio actives (DeviceState, bits bas = 1 : DEVICE_STATE_ACTIVE).</summary>
    private static HashSet<string> ActiveOutputs()
    {
        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using var render = Registry.LocalMachine.OpenSubKey(RenderKey);
        foreach (var id in render?.GetSubKeyNames() ?? [])
        {
            using var device = render!.OpenSubKey(id);
            if (device?.GetValue("DeviceState") is int state && (state & 0xF) == 1)
            {
                ids.Add(id);
            }
        }

        return ids;
    }
}
