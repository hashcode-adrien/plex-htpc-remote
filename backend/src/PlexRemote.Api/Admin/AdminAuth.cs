using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace PlexRemote.Api.Admin;

public sealed class AdminLockedException(string message) : Exception(message);

public sealed class InvalidPinException(string message) : Exception(message);

/// <summary>
/// Code PIN de l'écran Réglages (la télécommande elle-même reste sans authentification). Le PIN est choisi à la première
/// ouverture des Réglages ; il n'est stocké que haché (PBKDF2). Une session = jeton aléatoire dans un cookie HttpOnly, valable
/// 30 jours, dont seul le hachage est conservé. Après 5 codes faux : attente croissante (1 min, 2 min… 1 h au plus).
/// Fichier : %ProgramData%\PlexRemote\admin.json.
/// </summary>
public sealed partial class AdminAuth(string path, ILogger<AdminAuth> logger)
{
    public const string Cookie = "pr_admin";
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromDays(30);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly Lock _gate = new();
    private State? _state;
    private int _failures;
    private DateTimeOffset _lockedUntil = DateTimeOffset.MinValue;

    private sealed record Session(string TokenHash, DateTimeOffset Expires);

    private sealed record State(string? PinHash, string? PinSalt, List<Session> Sessions);

    public bool PinSet
    {
        get
        {
            lock (_gate)
            {
                return Current.PinHash is not null;
            }
        }
    }

    private State Current => _state ??= Load();

    public bool IsSignedIn(HttpContext context)
    {
        if (context.Request.Cookies[Cookie] is not { Length: > 0 } token)
        {
            return false;
        }

        var hash = Hash(token);
        lock (_gate)
        {
            return Current.PinHash is not null
                && Current.Sessions.Any(s => s.Expires > DateTimeOffset.UtcNow && CryptographicOperations.FixedTimeEquals(Convert.FromHexString(s.TokenHash), hash));
        }
    }

    /// <summary>Nouveau PIN (4 à 12 chiffres) : toutes les sessions existantes sont fermées.</summary>
    public void SetPin(string pin)
    {
        if (!PinFormat().IsMatch(pin))
        {
            throw new InvalidPinException(Texts.T("Le code doit faire 4 à 12 chiffres.", "The code must be 4 to 12 digits long."));
        }

        var salt = RandomNumberGenerator.GetBytes(16);
        lock (_gate)
        {
            _state = new State(Convert.ToHexString(Derive(pin, salt)), Convert.ToHexString(salt), []);
            Save();
        }
    }

    public bool Verify(string pin, string? from)
    {
        lock (_gate)
        {
            var now = DateTimeOffset.UtcNow;
            if (now < _lockedUntil)
            {
                throw new AdminLockedException(Texts.T($"Trop d'essais : réessayer dans {Math.Ceiling((_lockedUntil - now).TotalMinutes)} min.", $"Too many attempts: try again in {Math.Ceiling((_lockedUntil - now).TotalMinutes)} min."));
            }

            if (Current is { PinHash: { } stored, PinSalt: { } salt }
                && CryptographicOperations.FixedTimeEquals(Derive(pin, Convert.FromHexString(salt)), Convert.FromHexString(stored)))
            {
                _failures = 0;
                return true;
            }

            _failures++;
            Log.WrongPin(logger, from, _failures);
            if (_failures >= 5)
            {
                _lockedUntil = now + TimeSpan.FromMinutes(Math.Min(60, Math.Pow(2, _failures - 5)));
            }

            return false;
        }
    }

    public void SignIn(HttpContext context)
    {
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        lock (_gate)
        {
            Current.Sessions.RemoveAll(s => s.Expires <= DateTimeOffset.UtcNow);
            Current.Sessions.Add(new Session(Convert.ToHexString(Hash(token)), DateTimeOffset.UtcNow + SessionLifetime));
            Save();
        }

        context.Response.Cookies.Append(Cookie, token, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Strict,
            Path = "/api",
            MaxAge = SessionLifetime,
            IsEssential = true,
        });
    }

    public void SignOut(HttpContext context)
    {
        if (context.Request.Cookies[Cookie] is { Length: > 0 } token)
        {
            var hash = Convert.ToHexString(Hash(token));
            lock (_gate)
            {
                Current.Sessions.RemoveAll(s => s.TokenHash == hash);
                Save();
            }
        }

        context.Response.Cookies.Delete(Cookie, new CookieOptions { Path = "/api" });
    }

    private static byte[] Derive(string pin, byte[] salt) => Rfc2898DeriveBytes.Pbkdf2(pin, salt, 200_000, HashAlgorithmName.SHA256, 32);

    private static byte[] Hash(string token) => SHA256.HashData(Encoding.UTF8.GetBytes(token));

    private State Load()
    {
        try
        {
            if (File.Exists(path) && JsonSerializer.Deserialize<State>(File.ReadAllText(path), Json) is { } state)
            {
                return state with { Sessions = state.Sessions ?? [] };
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            Log.AdminFileUnreadable(logger, e);
        }

        return new State(null, null, []);
    }

    private void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, JsonSerializer.Serialize(_state, Json));
    }

    [GeneratedRegex(@"^\d{4,12}$")]
    private static partial Regex PinFormat();
}
