namespace PlexRemote.Api;

internal static class ListExtensions
{
    public static T? FirstOrNull<T>(this IReadOnlyList<T>? list) where T : class =>
        list is { Count: > 0 } ? list[0] : null;
}

internal static partial class Log
{
    [LoggerMessage(Level = LogLevel.Warning, Message = "Jeton Plex absent : dotnet user-secrets set Plex:Token <jeton> --id plex-remote")]
    public static partial void MissingToken(ILogger logger);

    [LoggerMessage(Level = LogLevel.Information, Message = "Lecture : {State}, média {RatingKey}")]
    public static partial void PlaybackChanged(ILogger logger, string state, string? ratingKey);

    [LoggerMessage(Level = LogLevel.Information, Message = "Progression déclarée au serveur : média {RatingKey} {State} à {Time} ms")]
    public static partial void ProgressReported(ILogger logger, string ratingKey, string state, long time);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Déclaration de la progression impossible")]
    public static partial void ProgressFailed(ILogger logger, Exception exception);

    [LoggerMessage(Level = LogLevel.Information, Message = "Sortie audio perdue pendant la pause : média {RatingKey} rechargé à {Time} ms")]
    public static partial void AudioReload(ILogger logger, string ratingKey, long time);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Commande {Path} sans réponse de Plex HTPC : tenue pour transmise")]
    public static partial void CommandUnanswered(ILogger logger, string path);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Réglages : code PIN faux depuis {From} ({Failures} échec(s) de suite)")]
    public static partial void WrongPin(ILogger logger, string? from, int failures);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Réglages : admin.json illisible, code PIN à recréer")]
    public static partial void AdminFileUnreadable(ILogger logger, Exception exception);

    [LoggerMessage(Level = LogLevel.Information, Message = "Réglages : {Action} depuis {From}")]
    public static partial void AdminAction(ILogger logger, string action, System.Net.IPAddress? from);
}
