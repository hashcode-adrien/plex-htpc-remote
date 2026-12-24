using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Xml.Linq;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;

namespace PlexRemote.Api.Plex;

public sealed class PlexOptions
{
    /// <summary>Adresse du serveur Plex vue par l'API, et transmise au lecteur pour lire le média.</summary>
    public Uri BaseUrl { get; set; } = new("http://127.0.0.1:32400");

    /// <summary>Jeton Plex (user-secrets « plex-remote » ou variable d'environnement Plex__Token).</summary>
    public string Token { get; set; } = "";

    /// <summary>Identifiant du lecteur à piloter ; vide : premier lecteur dont le produit contient <see cref="PlayerProduct"/>.</summary>
    public string? PlayerId { get; set; }

    public string PlayerProduct { get; set; } = "Plex HTPC";
}

/// <summary>État du lecteur vidéo : playing, paused, buffering ou stopped ; position et durée en millisecondes.</summary>
public sealed record PlayerTimeline(string State, long Time, long Duration, string? RatingKey);

/// <summary>Plex player not found (Plex HTPC closed or not signed in).</summary>
public sealed class PlayerUnavailableException() : Exception(Texts.T("Plex HTPC n'est pas lancé ou n'est pas visible du serveur Plex.", "Plex HTPC is not running or the Plex server cannot see it."));

/// <summary>
/// Accès au serveur Plex. Les commandes au lecteur (protocole Companion) passent par le serveur
/// (en-tête X-Plex-Target-Client-Identifier) : Plex HTPC n'ouvre aucun port.
/// </summary>
public sealed class PlexClient(HttpClient http, IOptions<PlexOptions> options, ILogger<PlexClient> logger)
{
    public const string ClientIdentifier = "plex-remote";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
    };

    // Le commandID envoyé au serveur Plex n'est PAS celui que reçoit Plex HTPC (le serveur renumérote) : ce compteur ne
    // sert qu'à rester croissant d'un redémarrage à l'autre (dixièmes de seconde depuis 2026), par prudence.
    private static int _commandId = (int)((DateTimeOffset.UtcNow - new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero)).TotalMilliseconds / 100);

    /// <summary>
    /// Délai d'attente de la réponse du lecteur à une commande (le serveur Plex attend la réponse de Plex HTPC). Une réponse
    /// normale arrive en moins d'une seconde ; au-delà, la commande est tenue pour transmise (voir <see cref="SendPlayerCommandAsync"/>).
    /// </summary>
    private static readonly TimeSpan CommandTimeout = TimeSpan.FromSeconds(3);
    private string? _serverId;

    private PlexOptions Options => options.Value;

    public static void Configure(HttpClient http, PlexOptions o)
    {
        http.BaseAddress = o.BaseUrl;
        http.Timeout = TimeSpan.FromSeconds(20);
        http.DefaultRequestHeaders.Add("Accept", "application/json");
        http.DefaultRequestHeaders.Add("X-Plex-Token", o.Token);
        http.DefaultRequestHeaders.Add("X-Plex-Client-Identifier", ClientIdentifier);
        http.DefaultRequestHeaders.Add("X-Plex-Product", "Plex Remote");
        http.DefaultRequestHeaders.Add("X-Plex-Device-Name", "Plex Remote");
        http.DefaultRequestHeaders.Add("X-Plex-Platform", "Web");
    }

    public async Task<PlexContainer> GetAsync(string pathAndQuery, CancellationToken ct, int? start = null, int? size = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, pathAndQuery);
        if (start is not null)
        {
            request.Headers.Add("X-Plex-Container-Start", start.Value.ToString(CultureInfo.InvariantCulture));
            request.Headers.Add("X-Plex-Container-Size", (size ?? 50).ToString(CultureInfo.InvariantCulture));
        }

        using var response = await http.SendAsync(request, ct);
        response.EnsureSuccessStatusCode();
        var envelope = await response.Content.ReadFromJsonAsync<PlexEnvelope>(Json, ct);
        return envelope?.MediaContainer ?? new PlexContainer();
    }

    public async Task<(byte[] Bytes, string ContentType)?> GetImageAsync(string path, int width, int height, CancellationToken ct)
    {
        var url = QueryHelpers.AddQueryString("/photo/:/transcode", new Dictionary<string, string?>
        {
            ["width"] = width.ToString(CultureInfo.InvariantCulture),
            ["height"] = height.ToString(CultureInfo.InvariantCulture),
            ["minSize"] = "1",
            ["upscale"] = "1",
            ["url"] = path,
        });
        using var response = await http.GetAsync(url, ct);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        var bytes = await response.Content.ReadAsByteArrayAsync(ct);
        return (bytes, response.Content.Headers.ContentType?.MediaType ?? "image/jpeg");
    }

    public async Task<string> GetServerIdAsync(CancellationToken ct)
    {
        if (_serverId is null)
        {
            var identity = await GetAsync("/identity", ct);
            _serverId = identity.MachineIdentifier ?? throw new InvalidOperationException("Identifiant du serveur Plex introuvable.");
        }

        return _serverId;
    }

    public async Task<PlexDevice?> FindPlayerAsync(CancellationToken ct)
    {
        var clients = await GetAsync("/clients", ct);
        var players = clients.Server ?? [];
        return string.IsNullOrWhiteSpace(Options.PlayerId)
            ? players.FirstOrDefault(p => p.Product?.Contains(Options.PlayerProduct, StringComparison.OrdinalIgnoreCase) == true)
            : players.FirstOrDefault(p => p.MachineIdentifier == Options.PlayerId);
    }

    public async Task<PlexDevice> RequirePlayerAsync(CancellationToken ct) =>
        await FindPlayerAsync(ct) is { MachineIdentifier: not null } player ? player : throw new PlayerUnavailableException();

    /// <summary>
    /// Position du lecteur (Companion, <c>/player/timeline/poll</c> relayé par le serveur). Plex HTPC ne déclare pas à
    /// <c>/status/sessions</c> un média lancé par Companion : cette lecture reste la seule source fiable.
    /// Exige les en-têtes X-Plex-Device-Name / Platform / Product (sinon 400), posés par <see cref="Configure"/>.
    /// </summary>
    public async Task<PlayerTimeline?> PollTimelineAsync(string playerId, CancellationToken ct)
    {
        var url = QueryHelpers.AddQueryString("/player/timeline/poll", new Dictionary<string, string?>
        {
            ["wait"] = "0",
            ["commandID"] = Interlocked.Increment(ref _commandId).ToString(CultureInfo.InvariantCulture),
        });
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.TryAddWithoutValidation("Accept", "application/xml");
        request.Headers.Add("X-Plex-Target-Client-Identifier", playerId);
        using var response = await http.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        var body = await response.Content.ReadAsStringAsync(ct);
        if (string.IsNullOrWhiteSpace(body))
        {
            return null; // lecteur sans réponse (corps vide)
        }

        var xml = XDocument.Parse(body);
        var video = xml.Descendants("Timeline").FirstOrDefault(t => (string?)t.Attribute("type") == "video");
        var state = (string?)video?.Attribute("state");
        if (video is null || state is null)
        {
            return null;
        }

        return new PlayerTimeline(
            state,
            ParseLong((string?)video.Attribute("time")),
            ParseLong((string?)video.Attribute("duration")),
            (string?)video.Attribute("ratingKey"));
    }

    /// <summary>
    /// Déclare la position au serveur (<c>/:/timeline</c>) : Plex HTPC ne le fait pas pour un média lancé par la télécommande,
    /// d'où « Reprendre » / « À suivre » figés sur un ancien épisode.
    /// </summary>
    public async Task ReportTimelineAsync(string ratingKey, string state, long time, long duration, CancellationToken ct)
    {
        var url = QueryHelpers.AddQueryString("/:/timeline", new Dictionary<string, string?>
        {
            ["ratingKey"] = ratingKey,
            ["key"] = $"/library/metadata/{ratingKey}",
            ["identifier"] = "com.plexapp.plugins.library",
            ["state"] = state,
            ["time"] = time.ToString(CultureInfo.InvariantCulture),
            ["duration"] = duration.ToString(CultureInfo.InvariantCulture),
        });
        using var response = await http.GetAsync(url, ct);
        response.EnsureSuccessStatusCode();
    }

    private static long ParseLong(string? value) =>
        long.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) ? n : 0;

    private (string Key, PlexMetadata Item)? _lastItem;

    /// <summary>Fiche d'un média (la dernière est gardée : la télécommande interroge toutes les 1,5 s).</summary>
    public async Task<PlexMetadata?> GetItemAsync(string ratingKey, CancellationToken ct)
    {
        if (_lastItem is { } cached && cached.Key == ratingKey)
        {
            return cached.Item;
        }

        var container = await GetAsync($"/library/metadata/{Uri.EscapeDataString(ratingKey)}", ct);
        var item = container.Metadata.FirstOrNull();
        if (item is not null)
        {
            _lastItem = (ratingKey, item);
        }

        return item;
    }

    /// <summary>
    /// Envoie une commande Companion (/player/...) au lecteur, relayée par le serveur. Sans réponse dans le délai, la commande
    /// est tenue pour transmise : quand le compteur de commandes du serveur est passé sous celui de Plex HTPC (AGENTS.md),
    /// le lecteur exécute la commande mais le serveur rejette sa réponse. Afficher une erreur 3 à 8 s plus tard, pour une
    /// commande exécutée, faisait apparaître des messages sans rapport avec l'action en cours (constaté le 2026-12-08).
    /// L'écran suit l'état réel du lecteur (relevé périodique).
    /// </summary>
    public async Task SendPlayerCommandAsync(string path, IDictionary<string, string?> query, CancellationToken ct)
    {
        var player = await RequirePlayerAsync(ct);
        query["commandID"] = Interlocked.Increment(ref _commandId).ToString(CultureInfo.InvariantCulture);
        using var request = new HttpRequestMessage(HttpMethod.Get, QueryHelpers.AddQueryString(path, query));
        request.Headers.Add("X-Plex-Target-Client-Identifier", player.MachineIdentifier);

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(CommandTimeout);
        try
        {
            using var response = await http.SendAsync(request, timeout.Token);
            response.EnsureSuccessStatusCode();
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            Log.CommandUnanswered(logger, path);
        }
    }

    /// <summary>Crée une file de lecture (suite des épisodes pour une série) et la lance sur le lecteur.</summary>
    public async Task PlayAsync(string ratingKey, long offset, CancellationToken ct)
    {
        var serverId = await GetServerIdAsync(ct);
        var uri = $"server://{serverId}/com.plexapp.plugins.library/library/metadata/{ratingKey}";
        var queueUrl = QueryHelpers.AddQueryString("/playQueues", new Dictionary<string, string?>
        {
            ["type"] = "video",
            ["uri"] = uri,
            ["shuffle"] = "0",
            ["repeat"] = "0",
            ["continuous"] = "1",
            ["includeChapters"] = "1",
        });
        using var response = await http.PostAsync(queueUrl, null, ct);
        response.EnsureSuccessStatusCode();
        var queue = (await response.Content.ReadFromJsonAsync<PlexEnvelope>(Json, ct))?.MediaContainer;
        var queueId = queue?.PlayQueueID ?? throw new InvalidOperationException("File de lecture non créée.");

        var server = Options.BaseUrl;
        await SendPlayerCommandAsync("/player/playback/playMedia", new Dictionary<string, string?>
        {
            ["key"] = $"/library/metadata/{ratingKey}",
            ["offset"] = offset.ToString(CultureInfo.InvariantCulture),
            ["machineIdentifier"] = serverId,
            ["address"] = server.Host,
            ["port"] = server.Port.ToString(CultureInfo.InvariantCulture),
            ["protocol"] = server.Scheme,
            ["token"] = Options.Token,
            ["containerKey"] = $"/playQueues/{queueId.ToString(CultureInfo.InvariantCulture)}?own=1&window=200",
            ["type"] = "video",
        }, ct);
    }

    /// <summary>
    /// Recharge le média à la même position (arrêt puis lancement) : seul moyen de rétablir le son quand mpv a désactivé
    /// la piste audio après la perte de la sortie (voir <see cref="AudioWatch"/>).
    /// </summary>
    public async Task ReloadAsync(string playerId, string ratingKey, long offset, CancellationToken ct)
    {
        await SendPlayerCommandAsync("/player/playback/stop", new Dictionary<string, string?> { ["type"] = "video" }, ct);
        for (var i = 0; i < 10 && (await PollTimelineAsync(playerId, ct))?.State is "paused" or "playing" or "buffering"; i++)
        {
            await Task.Delay(300, ct);
        }

        await PlayAsync(ratingKey, offset, ct);
    }
}
