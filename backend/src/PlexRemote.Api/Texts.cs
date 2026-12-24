namespace PlexRemote.Api;

/// <summary>
/// Messages renvoyés à la PWA, en français ou en anglais selon le téléphone (première langue d'Accept-Language).
/// Hors requête (services d'arrière-plan, journal) : français.
/// </summary>
internal static class Texts
{
    private static readonly AsyncLocal<bool> English = new();

    /// <summary>À appeler avant tout autre traitement de la requête : la langue suit le flux asynchrone.</summary>
    public static void UseLanguageOf(HttpRequest request) =>
        English.Value = !request.Headers.AcceptLanguage.ToString().TrimStart().StartsWith("fr", StringComparison.OrdinalIgnoreCase);

    public static string T(string fr, string en) => English.Value ? en : fr;
}
