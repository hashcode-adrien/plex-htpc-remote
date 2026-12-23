namespace PlexRemote.Api.Plex;

/// <summary>
/// Déclare au serveur Plex la progression du lecteur, même téléphone éteint. Plex HTPC ne déclare que les médias lancés depuis
/// sa propre interface : sans cela, la position de reprise et le prochain épisode (« À suivre ») restent figés sur le premier
/// épisode lancé. Le serveur marque lui-même un média comme vu à 90 % (ne pas appeler /:/scrobble : double comptage) ; le dernier état connu est envoyé « stopped » à l'arrêt ou au changement.
/// </summary>
public sealed class ProgressReporter(IServiceProvider services, AudioWatch audio, ILogger<ProgressReporter> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);

    private (string RatingKey, long Time, long Duration)? _last;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await TickAsync(stoppingToken);
            }
            #pragma warning disable CA1031 // Le relevé ne doit jamais arrêter l'application : toute erreur → nouvel essai au prochain tour.
            catch (Exception e) when (!stoppingToken.IsCancellationRequested)
#pragma warning restore CA1031
            {
                Log.ProgressFailed(logger, e);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task TickAsync(CancellationToken ct)
    {
        var plex = services.GetRequiredService<PlexClient>();
        var player = await plex.FindPlayerAsync(ct);
        var timeline = player?.MachineIdentifier is null ? null : await plex.PollTimelineAsync(player.MachineIdentifier, ct);
        if (timeline is not null)
        {
            audio.Observe(timeline.State == "stopped" ? null : timeline.RatingKey);
        }

        // Média précédent terminé ou remplacé : dernier état « stopped » pour que le serveur garde la position.
        if (_last is { } previous && (timeline is null || timeline.State == "stopped" || timeline.RatingKey != previous.RatingKey))
        {
            await plex.ReportTimelineAsync(previous.RatingKey, "stopped", previous.Time, previous.Duration, ct);
            Log.ProgressReported(logger, previous.RatingKey, "stopped", previous.Time);
            _last = null;
        }

        if (timeline is not { RatingKey: not null, State: "playing" or "paused" or "buffering" })
        {
            return;
        }

        var duration = timeline.Duration;
        if (_last?.RatingKey != timeline.RatingKey)
        {
            Log.ProgressReported(logger, timeline.RatingKey, timeline.State, timeline.Time);
        }

        await plex.ReportTimelineAsync(timeline.RatingKey, timeline.State, timeline.Time, duration, ct);
        _last = (timeline.RatingKey, timeline.Time, duration);
    }
}
