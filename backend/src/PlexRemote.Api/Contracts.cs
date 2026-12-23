using PlexRemote.Api.Plex;

namespace PlexRemote.Api;

// Objets renvoyés à l'application web. Les images sont des chemins Plex (/library/...),
// servis par GET /api/image : le jeton Plex ne quitte jamais l'API.

public sealed record LibraryDto(string Key, string Type, string Title);

public sealed record PageDto<T>(int Total, IReadOnlyList<T> Items);

public sealed record ItemDto(
    string RatingKey,
    string Type,
    string Title,
    string? ParentTitle,
    string? GrandparentTitle,
    string? ParentRatingKey,
    string? GrandparentRatingKey,
    int? Year,
    string? Summary,
    string? Tagline,
    string? ContentRating,
    double? AudienceRating,
    string? Thumb,
    string? Art,
    long? Duration,
    long? ViewOffset,
    bool Watched,
    int? LeafCount,
    int? ViewedLeafCount,
    int? ChildCount,
    int? Index,
    int? ParentIndex,
    string? OriginallyAvailableAt,
    IReadOnlyList<string> Genres,
    IReadOnlyList<string> Directors,
    IReadOnlyList<string> Cast,
    string? Quality,
    MediaInfoDto? Media)
{
    public static ItemDto From(PlexMetadata m)
    {
        var isEpisode = m.Type == "episode";
        var watched = m.Type is "show" or "season"
            ? m.LeafCount is > 0 && m.ViewedLeafCount == m.LeafCount
            : m.ViewCount is > 0;
        var media = m.Media is { Count: > 0 } ? m.Media[0] : null;
        var quality = media is null
            ? null
            : string.Join(" · ", new[] { FormatResolution(media.VideoResolution), media.AudioCodec?.ToUpperInvariant() }
                .Where(s => !string.IsNullOrEmpty(s)));

        return new ItemDto(
            m.RatingKey ?? "",
            m.Type ?? "",
            m.Title ?? "",
            m.ParentTitle,
            m.GrandparentTitle,
            m.ParentRatingKey,
            m.GrandparentRatingKey,
            m.Year,
            m.Summary,
            m.Tagline,
            m.ContentRating,
            m.AudienceRating,
            m.Thumb ?? m.ParentThumb ?? m.GrandparentThumb,
            isEpisode ? m.GrandparentArt ?? m.Art : m.Art ?? m.GrandparentArt,
            m.Duration,
            m.ViewOffset,
            watched,
            m.LeafCount,
            m.ViewedLeafCount,
            m.ChildCount,
            m.Index,
            m.ParentIndex,
            m.OriginallyAvailableAt,
            Tags(m.Genre),
            Tags(m.Director),
            Tags(m.Role, 12),
            string.IsNullOrEmpty(quality) ? null : quality,
            MediaInfoDto.From(media));
    }

    private static string[] Tags(IReadOnlyList<PlexTag>? tags, int max = int.MaxValue) =>
        tags is null ? [] : [.. tags.Select(t => t.Tag).OfType<string>().Take(max)];

    private static string? FormatResolution(string? r) => r?.ToUpperInvariant() switch
    {
        null or "" => null,
        "4K" => "4K",
        "SD" => "SD",
        var v => v + "p",
    };
}

/// <summary>Caractéristiques techniques du média : résolution, codecs, canaux, formats Dolby / HDR.</summary>
public sealed record MediaInfoDto(
    string? Resolution,
    string? VideoCodec,
    string? AudioCodec,
    int? AudioChannels,
    bool Atmos,
    string? Hdr)
{
    public static MediaInfoDto? From(PlexMedia? media)
    {
        if (media is null) return null;
        var streams = media.Part?.SelectMany(p => p.Stream ?? []).ToList() ?? [];
        var video = streams.FirstOrDefault(s => s.StreamType == 1);
        var audio = streams.FirstOrDefault(s => s.StreamType == 2 && s.Selected == true)
                    ?? streams.FirstOrDefault(s => s.StreamType == 2);

        var codec = (audio?.Codec ?? media.AudioCodec)?.ToLowerInvariant();
        var profile = (audio?.Profile ?? media.AudioProfile)?.ToLowerInvariant();
        // Plex donne « dca » avec un profil (dts-hd ma, dts-hd hra, dts:x…) et « eac3 » pour Dolby Digital Plus ;
        // Atmos : « Atmos » dans le titre du flux (TrueHD ou E-AC-3 JOC).
        var atmos = (audio?.ExtendedDisplayTitle ?? audio?.DisplayTitle ?? "").Contains("Atmos", StringComparison.OrdinalIgnoreCase);
        var audioName = codec switch
        {
            "truehd" => "truehd",
            "dca" or "dts" => profile switch
            {
                not null when profile.Contains("ma", StringComparison.Ordinal) => "dts-hd ma",
                not null when profile.Contains("hra", StringComparison.Ordinal) => "dts-hd hra",
                not null when profile.Contains('x') => "dts:x",
                _ => "dts",
            },
            var c => c,
        };

        string? hdr = null;
        if (video?.DOVIPresent == true) hdr = "dv";
        else if (video?.ColorTrc == "smpte2084") hdr = "hdr10";
        else if (video?.ColorTrc == "arib-std-b67") hdr = "hlg";

        return new MediaInfoDto(
            string.IsNullOrEmpty(media.VideoResolution) ? null : media.VideoResolution.ToLowerInvariant(),
            (video?.Codec ?? media.VideoCodec)?.ToLowerInvariant(),
            audioName,
            audio?.Channels ?? media.AudioChannels,
            atmos,
            hdr);
    }
}

public sealed record DetailDto(ItemDto Item, ItemDto? OnDeck);

public sealed record PlayerDto(string Id, string Name, string Product);

public sealed record NowPlayingDto(ItemDto Item, string State, long ViewOffset, long Duration);

public sealed record PlayerStatusDto(PlayerDto? Player, NowPlayingDto? NowPlaying);

public sealed record PlayRequest(string RatingKey, bool Resume);

public sealed record SeekRequest(long Offset);

public sealed record VolumeRequest(double Level);

public sealed record MuteRequest(bool Muted);

public sealed record PinRequest(string Pin);
