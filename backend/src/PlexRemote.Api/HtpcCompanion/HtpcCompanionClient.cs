using System.Net.Http.Headers;
using System.Text;
using Microsoft.Extensions.Options;

namespace PlexRemote.Api.HtpcCompanion;

public sealed class HtpcCompanionOptions
{
    /// <summary>API du service HtpcUnlock de HTPC Companion (SYSTEM) : routes /admin/* acceptées depuis 127.0.0.1 seulement.</summary>
    public string BaseUrl { get; set; } = "http://127.0.0.1:5098";

    /// <summary>Clé AdminApiKey de HTPC Companion, copiée dans secrets.json par Install.ps1 (jamais dans le dépôt).</summary>
    public string AdminKey { get; set; } = "";
}

public sealed class HtpcCompanionUnavailableException(string message) : Exception(message);

/// <summary>
/// Relais vers l'API d'administration de HTPC Companion (config.json, application des changements, mot de passe du
/// déverrouillage). Les réponses JSON sont transmises telles quelles ; seule la PWA authentifiée par PIN y accède.
/// </summary>
public sealed class HtpcCompanionClient(HttpClient http, IOptions<HtpcCompanionOptions> options)
{
    public bool Configured => !string.IsNullOrWhiteSpace(options.Value.AdminKey);

    public static void Configure(HttpClient http, HtpcCompanionOptions options)
    {
        http.BaseAddress = new Uri(options.BaseUrl.TrimEnd('/') + "/");
        http.Timeout = TimeSpan.FromSeconds(20);
        http.DefaultRequestHeaders.Add("X-Api-Key", options.AdminKey);
        http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
    }

    public async Task<IResult> ForwardAsync(HttpMethod method, string path, string? json, CancellationToken ct)
    {
        if (!Configured)
        {
            throw new HtpcCompanionUnavailableException(Texts.T("HTPC Companion n'est pas relié (clé absente) : relancer l'installation de Plex Remote.", "HTPC Companion is not linked (missing key): run the Plex Remote installer again."));
        }

        using var request = new HttpRequestMessage(method, path);
        if (json is not null)
        {
            request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        }

        try
        {
            using var response = await http.SendAsync(request, ct);
            var body = await response.Content.ReadAsStringAsync(ct);
            return Results.Content(body, response.Content.Headers.ContentType?.ToString() ?? "application/json", Encoding.UTF8, (int)response.StatusCode);
        }
        catch (HttpRequestException)
        {
            throw new HtpcCompanionUnavailableException(Texts.T("Le service HTPC Companion (HtpcUnlock) ne répond pas.", "The HTPC Companion service (HtpcUnlock) is not responding."));
        }
    }
}
