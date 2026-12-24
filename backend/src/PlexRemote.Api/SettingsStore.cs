using System.Text.Json;

namespace PlexRemote.Api;

/// <summary>Réglages modifiables depuis la PWA (écran Réglages). Volume : échelle de l'ampli (0 à 98, 80 = 0 dB).</summary>
public sealed record AppSettings
{
    public double VolumeMin { get; init; } = 20;

    public double VolumeMax { get; init; } = 60;
}

public sealed class InvalidSettingsException(string message) : Exception(message);

/// <summary>
/// Réglages partagés par tous les téléphones, dans <c>%ProgramData%\PlexRemote\settings.json</c> (dossier modifiable par
/// le compte de l'application, voir Install.ps1). Fichier absent ou illisible : valeurs par défaut.
/// </summary>
public sealed class SettingsStore(string path)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly Lock _gate = new();
    private AppSettings? _current;

    public AppSettings Get()
    {
        lock (_gate)
        {
            return _current ??= Load();
        }
    }

    public AppSettings Save(AppSettings settings)
    {
        if (settings.VolumeMin < 0 || settings.VolumeMax > 98 || settings.VolumeMin >= settings.VolumeMax)
        {
            throw new InvalidSettingsException(Texts.T("Bornes de volume invalides : 0 ≤ minimum < maximum ≤ 98.", "Invalid volume limits: 0 ≤ minimum < maximum ≤ 98."));
        }

        lock (_gate)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, JsonSerializer.Serialize(settings, Json));
            return _current = settings;
        }
    }

    private AppSettings Load()
    {
        try
        {
            return File.Exists(path) ? JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(path), Json) ?? new() : new();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return new();
        }
    }
}
