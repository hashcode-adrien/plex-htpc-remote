namespace PlexRemote.Api.Plex;

// Réponses JSON du serveur Plex (Accept: application/json) : { "MediaContainer": { ... } }.
// Seuls les champs utilisés sont déclarés.

public sealed class PlexEnvelope
{
    public PlexContainer? MediaContainer { get; init; }
}

public sealed class PlexContainer
{
    public int Size { get; init; }
    public int? TotalSize { get; init; }
    public string? MachineIdentifier { get; init; }
    public long? PlayQueueID { get; init; }
    public IReadOnlyList<PlexMetadata>? Metadata { get; init; }
    public IReadOnlyList<PlexDirectory>? Directory { get; init; }
    public IReadOnlyList<PlexHub>? Hub { get; init; }
    public IReadOnlyList<PlexDevice>? Server { get; init; }
}

public sealed class PlexDirectory
{
    public string? Key { get; init; }
    public string? Type { get; init; }
    public string? Title { get; init; }
}

public sealed class PlexHub
{
    public string? Type { get; init; }
    public IReadOnlyList<PlexMetadata>? Metadata { get; init; }
}

/// <summary>Lecteur annoncé au serveur (GET /clients).</summary>
public sealed class PlexDevice
{
    public string? Name { get; init; }
    public string? MachineIdentifier { get; init; }
    public string? Product { get; init; }
    public string? ProtocolCapabilities { get; init; }
}

public sealed class PlexMetadata
{
    public string? RatingKey { get; init; }
    public string? ParentRatingKey { get; init; }
    public string? GrandparentRatingKey { get; init; }
    public string? Type { get; init; }
    public string? Title { get; init; }
    public string? ParentTitle { get; init; }
    public string? GrandparentTitle { get; init; }
    public int? Year { get; init; }
    public string? Summary { get; init; }
    public string? Tagline { get; init; }
    public string? ContentRating { get; init; }
    public double? AudienceRating { get; init; }
    public string? Thumb { get; init; }
    public string? Art { get; init; }
    public string? ParentThumb { get; init; }
    public string? GrandparentThumb { get; init; }
    public string? GrandparentArt { get; init; }
    public long? Duration { get; init; }
    public long? ViewOffset { get; init; }
    public int? ViewCount { get; init; }
    public int? LeafCount { get; init; }
    public int? ViewedLeafCount { get; init; }
    public int? ChildCount { get; init; }
    public int? Index { get; init; }
    public int? ParentIndex { get; init; }
    public long? AddedAt { get; init; }
    public string? OriginallyAvailableAt { get; init; }
    public IReadOnlyList<PlexTag>? Genre { get; init; }
    public IReadOnlyList<PlexTag>? Director { get; init; }
    public IReadOnlyList<PlexTag>? Role { get; init; }
    public IReadOnlyList<PlexMedia>? Media { get; init; }
    public PlexSessionPlayer? Player { get; init; }
    public PlexOnDeck? OnDeck { get; init; }
}

public sealed class PlexTag
{
    public string? Tag { get; init; }
}

public sealed class PlexMedia
{
    public string? VideoResolution { get; init; }
    public string? VideoCodec { get; init; }
    public string? AudioCodec { get; init; }
    public int? AudioChannels { get; init; }
    public string? AudioProfile { get; init; }
    public IReadOnlyList<PlexPart>? Part { get; init; }
}

public sealed class PlexPart
{
    public IReadOnlyList<PlexTrack>? Stream { get; init; }
}

/// <summary>Flux d'un fichier (StreamType 1 = vidéo, 2 = audio).</summary>
public sealed class PlexTrack
{
    public int? StreamType { get; init; }
    public bool? Selected { get; init; }
    public string? Codec { get; init; }
    public string? Profile { get; init; }
    public int? Channels { get; init; }
    public string? DisplayTitle { get; init; }
    public string? ExtendedDisplayTitle { get; init; }
    public string? ColorTrc { get; init; }
    public bool? DOVIPresent { get; init; }
}

public sealed class PlexSessionPlayer
{
    public string? MachineIdentifier { get; init; }
    public string? Product { get; init; }
    public string? State { get; init; }
}

/// <summary>Prochain épisode d'une série (includeOnDeck=1) : Metadata est un objet, pas une liste.</summary>
public sealed class PlexOnDeck
{
    public PlexMetadata? Metadata { get; init; }
}
