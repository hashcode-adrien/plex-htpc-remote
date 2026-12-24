using System.Globalization;
using System.Net.Sockets;
using System.Text;
using Microsoft.Extensions.Options;

namespace PlexRemote.Api.Denon;

public sealed class DenonOptions
{
    /// <summary>Adresse de l'ampli (protocole Telnet Denon/Marantz, port 23) ; vide : volume indisponible.</summary>
    public string Host { get; set; } = "";

    public int Port { get; set; } = 23;
}

public sealed class DenonUnavailableException(string message) : Exception(message);

/// <summary>Volume maître (échelle absolue de l'ampli : 0 à Max, 80 = 0 dB) et sourdine.</summary>
public sealed record VolumeDto(double Level, double Max, bool Muted);

/// <summary>
/// Volume de l'ampli Denon. En passthrough (sortie exclusive, TrueHD en bitstream), ni Windows ni Plex HTPC ne peuvent
/// régler le volume : seul l'ampli le peut. Protocole texte : <c>MV?</c> → <c>MV50</c> (<c>MV505</c> = 50,5) et
/// <c>MVMAX 98</c> ; <c>MV45</c> règle ; <c>MU?</c> → <c>MUON</c>/<c>MUOFF</c> ; <c>MUON</c>/<c>MUOFF</c> règle. Commandes terminées par CR.
/// Une connexion par échange (l'ampli n'accepte que peu de sessions Telnet ; HTPC Companion en garde une).
/// </summary>
public sealed class DenonClient(IOptions<DenonOptions> options) : IDisposable
{
    private static readonly TimeSpan ConnectTimeout = TimeSpan.FromSeconds(3);
    private static readonly TimeSpan IdleTimeout = TimeSpan.FromMilliseconds(350);
    private readonly SemaphoreSlim _gate = new(1, 1);

    /// <summary>Maximum réglé sur l'ampli (MVMAX), relevé à chaque lecture : évite une lecture avant chaque réglage.</summary>
    private double? _max;

    public void Dispose() => _gate.Dispose();

    public bool Configured => !string.IsNullOrWhiteSpace(options.Value.Host);

    public async Task<VolumeDto> GetAsync(CancellationToken ct)
    {
        var volume = Parse(await ExchangeAsync("MV?\rMU?\r", reply => HasLevel(reply) && HasLine(reply, "MU"), ct));
        _max = volume.Max;
        return volume;
    }

    /// <summary>
    /// Règle le volume, borné à [<paramref name="min"/>, <paramref name="max"/>] (écran Réglages) et au maximum de l'ampli
    /// (plafond de sécurité). Pas de 0,5 : MV45 ou MV455 (3 chiffres = demi-pas). Retour dès que l'ampli confirme (« MV45 »).
    /// </summary>
    public async Task SetVolumeAsync(double level, double min, double max, CancellationToken ct)
    {
        var ceiling = Math.Min(max, _max ?? (await GetAsync(ct)).Max);
        var clamped = Math.Round(Math.Clamp(level, Math.Min(min, ceiling), ceiling) * 2, MidpointRounding.AwayFromZero) / 2;
        var whole = (int)Math.Floor(clamped);
        var text = clamped % 1 == 0
            ? whole.ToString("00", CultureInfo.InvariantCulture)
            : whole.ToString("00", CultureInfo.InvariantCulture) + "5";
        // MV? ensuite : l'ampli ne répond rien à un réglage égal au niveau actuel (attente de 3 s constatée sans cela).
        await ExchangeAsync($"MV{text}\rMV?\r", HasLevel, ct);
    }

    public Task SetMuteAsync(bool muted, CancellationToken ct) =>
        ExchangeAsync(muted ? "MUON\r" : "MUOFF\r", reply => HasLine(reply, "MU"), ct);

    /// <summary>Lignes complètes reçues (terminées par CR) : la dernière, partielle ou vide, est ignorée.</summary>
    private static IEnumerable<string> Lines(string reply) => reply.Split('\r', '\n').SkipLast(1).Where(l => l.Length > 0);

    private static bool HasLevel(string reply) =>
        Lines(reply).Any(l => l.StartsWith("MV", StringComparison.Ordinal) && ParseVolume(l[2..]) is not null);

    private static bool HasLine(string reply, string prefix) => Lines(reply).Any(l => l.StartsWith(prefix, StringComparison.Ordinal));

    /// <summary>
    /// Envoie les commandes et lit jusqu'à ce que <paramref name="complete"/> soit vrai (réponse attendue reçue), sinon
    /// jusqu'au silence (350 ms) : l'ampli répond ligne par ligne, sans marqueur de fin. Attendre le silence à chaque
    /// échange rendait le curseur de volume lent (≈ 1 s par réglage).
    /// </summary>
    private async Task<string> ExchangeAsync(string commands, Func<string, bool> complete, CancellationToken ct)
    {
        if (!Configured)
        {
            throw new DenonUnavailableException(Texts.T("Ampli non configuré (Denon:Host).", "No receiver configured (Denon:Host)."));
        }

        await _gate.WaitAsync(ct);
        try
        {
            using var client = new TcpClient();
            using var connect = CancellationTokenSource.CreateLinkedTokenSource(ct);
            connect.CancelAfter(ConnectTimeout);
            try
            {
                await client.ConnectAsync(options.Value.Host, options.Value.Port, connect.Token);
            }
            catch (Exception e) when (e is SocketException or OperationCanceledException && !ct.IsCancellationRequested)
            {
                throw new DenonUnavailableException(Texts.T("L'ampli Denon ne répond pas.", "The Denon receiver is not responding."));
            }

            var stream = client.GetStream();
            await stream.WriteAsync(Encoding.ASCII.GetBytes(commands), ct);

            var received = new StringBuilder();
            var buffer = new byte[512];
            while (true)
            {
                using var idle = CancellationTokenSource.CreateLinkedTokenSource(ct);
                idle.CancelAfter(received.Length == 0 ? ConnectTimeout : IdleTimeout);
                try
                {
                    var read = await stream.ReadAsync(buffer, idle.Token);
                    if (read == 0)
                    {
                        break;
                    }

                    received.Append(Encoding.ASCII.GetString(buffer, 0, read));
                    if (complete(received.ToString()))
                    {
                        break;
                    }
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                {
                    break;
                }
            }

            return received.ToString();
        }
        catch (IOException)
        {
            throw new DenonUnavailableException(Texts.T("La connexion à l'ampli Denon a été coupée.", "The connection to the Denon receiver was closed."));
        }
        finally
        {
            _gate.Release();
        }
    }

    private static VolumeDto Parse(string reply)
    {
        double? level = null;
        double max = 98;
        var muted = false;
        foreach (var line in reply.Split('\r', '\n', StringSplitOptions.RemoveEmptyEntries))
        {
            if (line.StartsWith("MVMAX ", StringComparison.Ordinal))
            {
                max = ParseVolume(line[6..]) ?? max;
            }
            else if (line.StartsWith("MV", StringComparison.Ordinal))
            {
                level = ParseVolume(line[2..]) ?? level;
            }
            else if (line.StartsWith("MU", StringComparison.Ordinal))
            {
                muted = line.Trim() == "MUON";
            }
        }

        return level is { } l
            ? new VolumeDto(l, max, muted)
            : throw new DenonUnavailableException(Texts.T("Réponse inattendue de l'ampli Denon.", "Unexpected response from the Denon receiver."));
    }

    /// <summary>« 50 » → 50 ; « 505 » → 50,5 (trois chiffres : le dernier est une demi-unité).</summary>
    private static double? ParseVolume(string digits)
    {
        digits = digits.Trim();
        if (digits.Length is < 2 or > 3 || !digits.All(char.IsAsciiDigit))
        {
            return null;
        }

        var value = double.Parse(digits, CultureInfo.InvariantCulture);
        return digits.Length == 3 ? value / 10 : value;
    }
}
