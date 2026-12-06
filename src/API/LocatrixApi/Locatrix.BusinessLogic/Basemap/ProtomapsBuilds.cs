using System.Text.Json;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Abstractions;
namespace Locatrix.BusinessLogic.Basemap;

/// <summary>A Protomaps daily planet build (docs.protomaps.com/basemaps/downloads).</summary>
public sealed record ProtomapsBuild(
    [property: JsonPropertyName("key")] string Key,
    [property: JsonPropertyName("version")] string Version,
    [property: JsonPropertyName("size")] long Size,
    [property: JsonPropertyName("uploaded")] DateTimeOffset Uploaded,
    [property: JsonPropertyName("b3sum")] string? B3Sum)
{
    public string Url => ProtomapsBuilds.BuildHost + Key;
}

/// <summary>
/// The list of Protomaps daily builds. Terms (read 2026-12-02): the tiles are an ODbL Produced Work of
/// OpenStreetMap ("© OpenStreetMap" must be visible); hotlinking is discouraged, so the extract is copied to our own
/// storage; the bucket keeps every build of the last week and the latest of each patch version. Tiles of major
/// version 4 match the <c>@protomaps/basemaps</c> 5.x style used by the web app.
/// </summary>
public static class ProtomapsBuilds
{
    public const string ListUrl = "https://build-metadata.protomaps.dev/builds.json";
    public const string BuildHost = "https://build.protomaps.com/";
    public const int TileMajorVersion = 4;

    public static async Task<ProtomapsBuild> ResolveAsync(IRemoteFiles remote, string? key, CancellationToken ct)
    {
        var builds = JsonSerializer.Deserialize<List<ProtomapsBuild>>(await remote.GetAsync(ListUrl, ct))
            ?? throw new InvalidDataException($"{ListUrl} is empty.");
        return Pick(builds, key);
    }

    /// <summary>The build named <paramref name="key"/> (e.g. <c>20261202</c> or <c>20261202.pmtiles</c>), or the latest one of the supported major version.</summary>
    public static ProtomapsBuild Pick(IReadOnlyList<ProtomapsBuild> builds, string? key)
    {
        var supported = builds.Where(b => b.Version.StartsWith($"{TileMajorVersion}.", StringComparison.Ordinal)).ToList();
        if (key is not null)
        {
            var name = key.EndsWith(".pmtiles", StringComparison.Ordinal) ? key : key + ".pmtiles";
            var build = builds.FirstOrDefault(b => b.Key == name)
                ?? throw new ArgumentException($"Protomaps build {name} is not listed (the bucket keeps only recent builds).");
            return supported.Contains(build)
                ? build
                : throw new ArgumentException($"Protomaps build {name} has tiles version {build.Version}; the style needs {TileMajorVersion}.x.");
        }

        return supported.OrderByDescending(b => b.Uploaded).FirstOrDefault()
            ?? throw new InvalidDataException($"No Protomaps build with tiles version {TileMajorVersion}.x is listed.");
    }
}
