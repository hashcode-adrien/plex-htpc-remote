using System.Net.Http.Headers;
using Microsoft.Extensions.Options;

namespace PlexRemote.Api.HomeAssistant;

public sealed class HomeAssistantOptions
{
    /// <summary>Adresse de Home Assistant, ex. http://homeassistant.local:8123 ; vide : bouton indisponible.</summary>
    public string BaseUrl { get; set; } = "";

    /// <summary>Jeton d'accès longue durée (secrets.json, jamais dans le dépôt).</summary>
    public string Token { get; set; } = "";

    /// <summary>Script « Éteindre la TV » (Bravia + ampli Denon).</summary>
    public string PowerOffScript { get; set; } = "script.eteindre_la_tv";
}

public sealed class HomeAssistantUnavailableException(string message) : Exception(message);

public sealed class HomeAssistantClient(HttpClient http, IOptions<HomeAssistantOptions> options)
{
    private HomeAssistantOptions Options => options.Value;

    public bool Configured => !string.IsNullOrWhiteSpace(Options.BaseUrl) && !string.IsNullOrWhiteSpace(Options.Token);

    public static void Configure(HttpClient http, HomeAssistantOptions options)
    {
        if (!string.IsNullOrWhiteSpace(options.BaseUrl))
        {
            http.BaseAddress = new Uri(options.BaseUrl.TrimEnd('/') + "/");
        }
        http.Timeout = TimeSpan.FromSeconds(15);
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", options.Token);
    }

    /// <summary>Lance le script « Éteindre la TV » et attend sa fin (réponse de <c>script.&lt;id&gt;</c>).</summary>
    public async Task PowerOffTvAsync(CancellationToken ct)
    {
        if (!Configured)
        {
            throw new HomeAssistantUnavailableException(Texts.T("Home Assistant n'est pas configuré.", "Home Assistant is not configured."));
        }

        var script = Options.PowerOffScript.Replace("script.", "", StringComparison.Ordinal);
        using var response = await http.PostAsync(new Uri($"api/services/script/{script}", UriKind.Relative), new StringContent("{}"), ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new HomeAssistantUnavailableException(Texts.T($"Home Assistant a refusé la commande ({(int)response.StatusCode}).", $"Home Assistant refused the command ({(int)response.StatusCode})."));
        }
    }
}
