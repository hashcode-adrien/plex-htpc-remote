using System.Globalization;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.Extensions.Options;
using PlexRemote.Api;
using PlexRemote.Api.Plex;
using PlexRemote.Api.Denon;
using PlexRemote.Api.Admin;
using PlexRemote.Api.HomeAssistant;
using PlexRemote.Api.HtpcCompanion;
using PlexRemote.Api.Keyboard;

// Racine = dossier de l'exécutable : la tâche planifiée démarre dans System32 (wwwroot et appsettings introuvables sinon).
var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory });

// Jeton Plex hors dépôt : %ProgramData%\PlexRemote\secrets.json (version installée, lisible par le compte de la télé et les administrateurs),
// user-secrets « plex-remote » (développement) ou variable Plex__Token.
var dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "PlexRemote");
builder.Configuration.AddJsonFile(Path.Combine(dataDir, "secrets.json"), optional: true);
builder.Configuration.AddUserSecrets<Program>(optional: true);
builder.Configuration.AddEnvironmentVariables();
if (!builder.Environment.IsDevelopment())
{
    builder.Logging.AddProvider(new FileLoggerProvider(Path.Combine(dataDir, "logs", "plex-remote.log")));
}

builder.Services.Configure<PlexOptions>(builder.Configuration.GetSection("Plex"));
builder.Services.AddHttpClient<PlexClient>((sp, http) =>
    PlexClient.Configure(http, sp.GetRequiredService<IOptions<PlexOptions>>().Value));
builder.Services.Configure<DenonOptions>(builder.Configuration.GetSection("Denon"));
builder.Services.AddSingleton<DenonClient>();
builder.Services.AddSingleton(new SettingsStore(Path.Combine(dataDir, "settings.json")));
builder.Services.Configure<HomeAssistantOptions>(builder.Configuration.GetSection("HomeAssistant"));
builder.Services.AddHttpClient<HomeAssistantClient>((sp, http) =>
    HomeAssistantClient.Configure(http, sp.GetRequiredService<IOptions<HomeAssistantOptions>>().Value));
builder.Services.Configure<HtpcCompanionOptions>(builder.Configuration.GetSection("HtpcCompanion"));
builder.Services.AddHttpClient<HtpcCompanionClient>((sp, http) =>
    HtpcCompanionClient.Configure(http, sp.GetRequiredService<IOptions<HtpcCompanionOptions>>().Value));
builder.Services.AddSingleton(sp => new AdminAuth(Path.Combine(dataDir, "admin.json"), sp.GetRequiredService<ILogger<AdminAuth>>()));
builder.Services.AddSingleton<AudioWatch>();
builder.Services.AddHostedService<ProgressReporter>();
builder.Services.AddProblemDetails();

var app = builder.Build();

if (string.IsNullOrWhiteSpace(app.Services.GetRequiredService<IOptions<PlexOptions>>().Value.Token))
{
    Log.MissingToken(app.Logger);
}

app.Use((context, next) =>
{
    Texts.UseLanguageOf(context.Request);
    return next(context);
});

app.UseExceptionHandler(errors => errors.Run(async context =>
{
    var error = context.Features.Get<IExceptionHandlerFeature>()?.Error;
    var (status, title) = error switch
    {
        PlayerUnavailableException e => (StatusCodes.Status409Conflict, e.Message),
        KeyboardException e => (StatusCodes.Status409Conflict, e.Message),
        HomeAssistantUnavailableException e => (StatusCodes.Status502BadGateway, e.Message),
        DenonUnavailableException e => (StatusCodes.Status502BadGateway, e.Message),
        InvalidSettingsException e => (StatusCodes.Status400BadRequest, e.Message),
        InvalidPinException e => (StatusCodes.Status400BadRequest, e.Message),
        AdminLockedException e => (StatusCodes.Status429TooManyRequests, e.Message),
        HtpcCompanionUnavailableException e => (StatusCodes.Status502BadGateway, e.Message),
        OperationCanceledException when !context.RequestAborted.IsCancellationRequested =>
            (StatusCodes.Status504GatewayTimeout, Texts.T("Le serveur Plex met trop de temps à répondre.", "The Plex server is taking too long to respond.")),
        HttpRequestException => (StatusCodes.Status502BadGateway, Texts.T("Le serveur Plex ne répond pas.", "The Plex server is not responding.")),
        _ => (StatusCodes.Status500InternalServerError, Texts.T("Erreur inattendue.", "Unexpected error.")),
    };
    context.Response.StatusCode = status;
    await Results.Problem(title: title, statusCode: status).ExecuteAsync(context);
}));

app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");

// --- Bibliothèque ---------------------------------------------------------------------------

string[] sorts = ["addedAt:desc", "titleSort", "year:desc", "originallyAvailableAt:desc", "audienceRating:desc", "lastViewedAt:desc"];

api.MapGet("/libraries", async (PlexClient plex, CancellationToken ct) =>
{
    var sections = await plex.GetAsync("/library/sections", ct);
    return (sections.Directory ?? [])
        .Where(d => d is { Key: not null, Title: not null, Type: "movie" or "show" })
        .Select(d => new LibraryDto(d.Key!, d.Type!, d.Title!));
});

api.MapGet("/libraries/{key}/items", async (string key, string? sort, bool? unwatched, int? start, int? size,
    PlexClient plex, CancellationToken ct) =>
{
    var sections = await plex.GetAsync("/library/sections", ct);
    var section = sections.Directory?.FirstOrDefault(d => d.Key == key);
    if (section is null)
    {
        return Results.NotFound();
    }

    var isShow = section.Type == "show";
    var query = $"/library/sections/{Uri.EscapeDataString(key)}/all?type={(isShow ? 2 : 1)}&sort={(sorts.Contains(sort) ? sort : sorts[0])}";
    if (unwatched == true)
    {
        query += isShow ? "&unwatchedLeaves=1" : "&unwatched=1";
    }

    var page = await plex.GetAsync(query, ct, Math.Max(0, start ?? 0), Math.Clamp(size ?? 60, 1, 200));
    var items = (page.Metadata ?? []).Select(ItemDto.From).ToList();
    return Results.Ok(new PageDto<ItemDto>(page.TotalSize ?? items.Count, items));
});

api.MapGet("/continue", async (PlexClient plex, CancellationToken ct) =>
{
    var deck = await plex.GetAsync("/library/onDeck", ct, 0, 20);
    return (deck.Metadata ?? []).Select(ItemDto.From);
});

api.MapGet("/search", async (string q, PlexClient plex, CancellationToken ct) =>
{
    if (string.IsNullOrWhiteSpace(q))
    {
        return [];
    }

    var hubs = await plex.GetAsync($"/hubs/search?query={Uri.EscapeDataString(q)}&limit=20&includeCollections=0", ct);
    return (hubs.Hub ?? [])
        .Where(h => h.Type is "movie" or "show" or "episode")
        .SelectMany(h => h.Metadata ?? [])
        .Select(ItemDto.From);
});

api.MapGet("/items/{key}", async (string key, PlexClient plex, CancellationToken ct) =>
{
    var container = await plex.GetAsync($"/library/metadata/{Uri.EscapeDataString(key)}?includeOnDeck=1", ct);
    var item = container.Metadata.FirstOrNull();
    if (item is null)
    {
        return Results.NotFound();
    }

    var onDeck = item.OnDeck?.Metadata;
    return Results.Ok(new DetailDto(ItemDto.From(item), onDeck is null ? null : ItemDto.From(onDeck)));
});

api.MapGet("/items/{key}/children", async (string key, PlexClient plex, CancellationToken ct) =>
{
    var children = await plex.GetAsync($"/library/metadata/{Uri.EscapeDataString(key)}/children", ct);
    return (children.Metadata ?? []).Select(ItemDto.From);
});

api.MapGet("/image", async (string path, int? w, int? h, PlexClient plex, HttpContext http, CancellationToken ct) =>
{
    if (!path.StartsWith("/library/", StringComparison.Ordinal))
    {
        return Results.BadRequest();
    }

    var image = await plex.GetImageAsync(path, Math.Clamp(w ?? 300, 50, 1920), Math.Clamp(h ?? 450, 50, 1920), ct);
    if (image is null)
    {
        return Results.NotFound();
    }

    // L'URL de l'image Plex change avec l'image (horodatage dans le chemin) : cache long.
    http.Response.Headers.CacheControl = "public, max-age=604800, immutable";
    return Results.Bytes(image.Value.Bytes, image.Value.ContentType);
});

// --- Lecteur (Plex HTPC) ---------------------------------------------------------------------

string? lastPlayback = null;

api.MapGet("/player", async (PlexClient plex, CancellationToken ct) =>
{
    var player = await plex.FindPlayerAsync(ct);
    if (player?.MachineIdentifier is null)
    {
        return new PlayerStatusDto(null, null);
    }

    var info = new PlayerDto(player.MachineIdentifier, player.Name ?? "", player.Product ?? "");

    // Source principale : timeline Companion du lecteur (un média lancé par la télécommande n'apparaît pas dans
    // /status/sessions : Plex HTPC ne le déclare pas au serveur).
    var timeline = await plex.PollTimelineAsync(player.MachineIdentifier, ct);
    // Journal des changements d'état ou de média (diagnostic des enchaînements automatiques : épisode suivant, saut d'intro).
    var seen = timeline is null ? null : $"{timeline.State}|{timeline.RatingKey}";
    if (seen is not null && Interlocked.Exchange(ref lastPlayback, seen) != seen)
    {
        Log.PlaybackChanged(app.Logger, timeline!.State, timeline.RatingKey);
    }

    if (timeline is { RatingKey: not null, State: not "stopped" })
    {
        var item = await plex.GetItemAsync(timeline.RatingKey, ct);
        if (item is not null)
        {
            var duration = timeline.Duration > 0 ? timeline.Duration : item.Duration ?? 0;
            return new PlayerStatusDto(info, new NowPlayingDto(ItemDto.From(item), timeline.State, timeline.Time, duration));
        }
    }

    if (timeline is not null)
    {
        return new PlayerStatusDto(info, null);
    }

    // Secours (poll refusé) : session déclarée au serveur par le lecteur.
    var sessions = await plex.GetAsync("/status/sessions", ct);
    var session = sessions.Metadata?.FirstOrDefault(m => m.Player?.MachineIdentifier == player.MachineIdentifier);
    var nowPlaying = session is null
        ? null
        : new NowPlayingDto(ItemDto.From(session), session.Player?.State ?? "playing", session.ViewOffset ?? 0, session.Duration ?? 0);
    return new PlayerStatusDto(info, nowPlaying);
});

// Éteindre la TV : script Home Assistant « Éteindre la TV » (Bravia + ampli Denon).
api.MapGet("/tv/capabilities", (HomeAssistantClient ha) => new { powerOff = ha.Configured });
api.MapPost("/tv/power-off", async (HomeAssistantClient ha, CancellationToken ct) =>
{
    await ha.PowerOffTvAsync(ct);
    return Results.NoContent();
});

// Volume : celui de l'ampli Denon (en passthrough, Windows et Plex HTPC n'ont aucune action sur le son).
api.MapGet("/volume", async (DenonClient denon, CancellationToken ct) =>
    denon.Configured ? Results.Ok(await denon.GetAsync(ct)) : Results.NotFound());

// Bornes de l'écran Réglages appliquées ici aussi : aucun téléphone ne peut dépasser le maximum choisi.
api.MapPost("/volume", async (VolumeRequest request, DenonClient denon, SettingsStore settings, CancellationToken ct) =>
{
    var bounds = settings.Get();
    await denon.SetVolumeAsync(request.Level, bounds.VolumeMin, bounds.VolumeMax, ct);
    return Results.NoContent();
});

api.MapGet("/settings", (SettingsStore settings) => settings.Get());

// Écran Réglages : code PIN (la télécommande reste libre d'accès). Tout ce qui modifie un réglage passe par /api/admin.
var admin = api.MapGroup("/admin");
admin.MapGet("/status", (HttpContext context, AdminAuth auth) => new { pinSet = auth.PinSet, signedIn = auth.IsSignedIn(context) });
admin.MapPost("/pin", (PinRequest request, HttpContext context, AdminAuth auth, ILogger<Program> logger) =>
{
    // Premier PIN : libre ; changement : session ouverte exigée.
    if (auth.PinSet && !auth.IsSignedIn(context))
    {
        return Results.Problem(title: Texts.T("Code PIN requis.", "PIN code required."), statusCode: StatusCodes.Status401Unauthorized);
    }

    auth.SetPin(request.Pin);
    auth.SignIn(context);
    Log.AdminAction(logger, "code PIN défini", context.Connection.RemoteIpAddress);
    return Results.NoContent();
});
admin.MapPost("/login", (PinRequest request, HttpContext context, AdminAuth auth) =>
{
    if (!auth.Verify(request.Pin, context.Connection.RemoteIpAddress?.ToString()))
    {
        return Results.Problem(title: Texts.T("Code incorrect.", "Wrong code."), statusCode: StatusCodes.Status401Unauthorized);
    }

    auth.SignIn(context);
    return Results.NoContent();
});
admin.MapPost("/logout", (HttpContext context, AdminAuth auth) =>
{
    auth.SignOut(context);
    return Results.NoContent();
});

var secured = admin.MapGroup("").AddEndpointFilter(async (context, next) =>
    context.HttpContext.RequestServices.GetRequiredService<AdminAuth>().IsSignedIn(context.HttpContext)
        ? await next(context)
        : Results.Problem(title: Texts.T("Code PIN requis.", "PIN code required."), statusCode: StatusCodes.Status401Unauthorized));
secured.MapPut("/settings", (AppSettings request, SettingsStore settings) => settings.Save(request));

// HTPC Companion (kiosque, économiseur, déverrouillage…) : relais vers son API d'administration (127.0.0.1, clé dédiée).
secured.MapGet("/htpc/config", (HtpcCompanionClient htpc, CancellationToken ct) =>
    htpc.ForwardAsync(HttpMethod.Get, "admin/config", null, ct));
secured.MapGet("/htpc/apply", (HtpcCompanionClient htpc, CancellationToken ct) =>
    htpc.ForwardAsync(HttpMethod.Get, "admin/apply", null, ct));
secured.MapPut("/htpc/config", async (HttpRequest request, HtpcCompanionClient htpc, ILogger<Program> logger, CancellationToken ct) =>
{
    using var reader = new StreamReader(request.Body);
    var json = await reader.ReadToEndAsync(ct);
    Log.AdminAction(logger, "configuration HTPC Companion modifiée", request.HttpContext.Connection.RemoteIpAddress);
    return await htpc.ForwardAsync(HttpMethod.Put, "admin/config", json, ct);
});
secured.MapPut("/htpc/password", async (HttpRequest request, HtpcCompanionClient htpc, ILogger<Program> logger, CancellationToken ct) =>
{
    using var reader = new StreamReader(request.Body);
    var json = await reader.ReadToEndAsync(ct);
    Log.AdminAction(logger, "mot de passe du déverrouillage modifié", request.HttpContext.Connection.RemoteIpAddress);
    return await htpc.ForwardAsync(HttpMethod.Put, "admin/password", json, ct);
});

api.MapPost("/volume/mute", async (MuteRequest request, DenonClient denon, CancellationToken ct) =>
{
    await denon.SetMuteAsync(request.Muted, ct);
    return Results.NoContent();
});

api.MapPost("/player/play", async (PlayRequest request, PlexClient plex, CancellationToken ct) =>
{
    long offset = 0;
    if (request.Resume)
    {
        var item = (await plex.GetAsync($"/library/metadata/{Uri.EscapeDataString(request.RatingKey)}", ct)).Metadata.FirstOrNull();
        offset = item?.ViewOffset ?? 0;
    }

    await plex.PlayAsync(request.RatingKey, offset, ct);
    return Results.NoContent();
});

// Plex HTPC 1.71 ne traite par Companion que select, back et les flèches (web-client : PlexCompanion._handleCommand) ;
// home, menu (contextMenu) et infos (toggleOSD) passent par ses raccourcis clavier (inputmaps/keyboard.json), envoyés
// directement (SendInput) quand l'application tourne dans la session de l'écran. Retour aussi dans ce cas.
string[] companion = ["moveUp", "moveDown", "moveLeft", "moveRight", "select", "back"];
Dictionary<string, char> keyboard = new() { ["back"] = 'B', ["home"] = 'H', ["contextMenu"] = 'M', ["toggleOSD"] = 'I' };
string[] playback = ["play", "pause", "stop", "skipNext", "skipPrevious", "stepForward", "stepBack"];

api.MapGet("/player/capabilities", () => new { keyboard = KeyboardSender.Available });

api.MapPost("/player/navigation/{action}", async (string action, PlexClient plex, CancellationToken ct) =>
{
    if (keyboard.TryGetValue(action, out var key) && KeyboardSender.Available)
    {
        KeyboardSender.Press(key);
        return Results.NoContent();
    }

    if (!companion.Contains(action))
    {
        return Results.NotFound();
    }

    await plex.SendPlayerCommandAsync($"/player/navigation/{action}", new Dictionary<string, string?>(), ct);
    return Results.NoContent();
});

api.MapPost("/player/playback/{action}", async (string action, PlexClient plex, AudioWatch audio, ILogger<Program> logger, CancellationToken ct) =>
{
    if (!playback.Contains(action))
    {
        return Results.NotFound();
    }

    // Sortie audio perdue pendant le média (ampli en veille) : mpv a désactivé la piste, seule une recharge la rétablit.
    if (action == "play" && await plex.FindPlayerAsync(ct) is { MachineIdentifier: { } playerId }
        && await plex.PollTimelineAsync(playerId, ct) is { RatingKey: { } ratingKey, State: "paused" } paused
        && audio.IsLost(ratingKey))
    {
        Log.AudioReload(logger, ratingKey, paused.Time);
        await plex.ReloadAsync(playerId, ratingKey, paused.Time, ct);
        audio.Reset();
        return Results.NoContent();
    }

    await plex.SendPlayerCommandAsync($"/player/playback/{action}", new Dictionary<string, string?> { ["type"] = "video" }, ct);
    return Results.NoContent();
});

api.MapPost("/player/seek", async (SeekRequest request, PlexClient plex, CancellationToken ct) =>
{
    await plex.SendPlayerCommandAsync("/player/playback/seekTo", new Dictionary<string, string?>
    {
        ["type"] = "video",
        ["offset"] = Math.Max(0, request.Offset).ToString(CultureInfo.InvariantCulture),
    }, ct);
    return Results.NoContent();
});

api.MapFallback(() => Results.NotFound());
app.MapFallbackToFile("index.html");

app.Run();

public partial class Program;
