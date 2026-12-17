using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.Cli.Schema;

namespace Locatrix.Tests.Schema;

/// <summary>
/// Every published file in <c>src/UI/public/data</c> matches its JSON Schema (ADR-0033), and the files agree with the
/// catalog where a schema cannot say it: a manifest's parts, an overlay's declared properties. Tile archives
/// (<c>*.pmtiles</c>) are binary and skipped. All files are read (about 340 MB, a few seconds, in parallel).
/// </summary>
public partial class PublishedArtifactTests
{
    private static readonly Lazy<IReadOnlyDictionary<string, JsonSchemaValidator>> Validators = new(() =>
        ArtifactSchemas.Build().ToDictionary(s => s.FileName, s =>
        {
            using var document = JsonDocument.Parse(s.Text);
            return new JsonSchemaValidator(document.RootElement.Clone());
        }));

    /// <summary>The schema of a published file (path relative to the data folder, with '/'); null for a binary file.</summary>
    public static string? SchemaFor(string relative, JsonElement? root = null) => relative switch
    {
        "catalog.json" => ArtifactSchemas.Catalog,
        "catalog-details.json" => ArtifactSchemas.CatalogDetailsFile,
        _ when CatalogTextsPath().IsMatch(relative) => ArtifactSchemas.CatalogTextsFile,
        _ when CatalogDescriptionsPath().IsMatch(relative) => ArtifactSchemas.CatalogDescriptionsFile,
        "build-report.json" => ArtifactSchemas.BuildReportFile,
        "build-inputs.json" => ArtifactSchemas.BuildInputsFile,
        _ when relative.StartsWith("build-report/", StringComparison.Ordinal) => ArtifactSchemas.BuildStepIssuesFile,
        "changelog.json" => ArtifactSchemas.Changelog,
        "checks.json" => ArtifactSchemas.Checks,
        "links.json" => ArtifactSchemas.LinksFile,
        _ when relative.StartsWith("twins/", StringComparison.Ordinal) => ArtifactSchemas.TwinsFile,
        _ when relative.StartsWith("clusters/", StringComparison.Ordinal) => ArtifactSchemas.ClustersFile,
        _ when relative.StartsWith("standouts/", StringComparison.Ordinal) => ArtifactSchemas.StandoutsFile,
        _ when relative.StartsWith("relations/", StringComparison.Ordinal) => ArtifactSchemas.RelationsFile,
        _ when relative.StartsWith("gaps/", StringComparison.Ordinal) && relative.EndsWith("/index.json", StringComparison.Ordinal) => ArtifactSchemas.GapsSeriesIndexFile,
        _ when relative.StartsWith("gaps/", StringComparison.Ordinal) => ArtifactSchemas.GapsSeriesSchemaFile,
        _ when relative.StartsWith("representation/", StringComparison.Ordinal) => ArtifactSchemas.RepresentationFile,
        _ when relative.StartsWith("timetables/", StringComparison.Ordinal) => ArtifactSchemas.TimetableFile,
        _ when relative.StartsWith("transit/", StringComparison.Ordinal) && relative.EndsWith("/index.json", StringComparison.Ordinal) => ArtifactSchemas.TransitIndexFile,
        _ when relative.StartsWith("transit/", StringComparison.Ordinal) => ArtifactSchemas.TransitFeedFile,
        _ when relative.StartsWith("search/", StringComparison.Ordinal) => ArtifactSchemas.SearchIndexFile,
        _ when relative.StartsWith("timetable-stops/", StringComparison.Ordinal) => ArtifactSchemas.TimetableStopsFile,
        _ when ContentExamplesPath().IsMatch(relative) => ArtifactSchemas.ContentExamplesFile,
        _ when ContentPath().IsMatch(relative) => ArtifactSchemas.ContentFile,
        _ when relative.EndsWith(".pmtiles", StringComparison.Ordinal) => null,
        // Publishers' images (ADR-0085): not JSON; LogoImage checked each before it was published.
        _ when relative.StartsWith("logos/", StringComparison.Ordinal) => null,
        _ when EntitiesPath().IsMatch(relative) => ArtifactSchemas.Entities,
        _ when BoundsPath().IsMatch(relative) => ArtifactSchemas.Bounds,
        _ when BoundariesPath().IsMatch(relative) => ArtifactSchemas.Boundaries,
        _ when ObservationsPath().IsMatch(relative) =>
            root?.TryGetProperty("parts", out _) == true ? ArtifactSchemas.ObservationsManifest : ArtifactSchemas.Observations,
        _ when YearPath().IsMatch(relative) => ArtifactSchemas.ObservationsYear,
        _ when ItemsPath().IsMatch(relative) => ArtifactSchemas.ItemsFile,
        _ when OverlayPath().IsMatch(relative) => ArtifactSchemas.OverlayFeatures,
        _ when PlacePath().IsMatch(relative) => ArtifactSchemas.Place,
        _ => throw new InvalidDataException($"{relative}: no artifact schema covers this file; add one to ArtifactSchemas (ADR-0033)."),
    };

    // Reads every published file (about 1.1 GB): ./check.sh leaves it out (--filter-not-trait), ./build-test.sh runs it.
    [Fact]
    [Trait("Category", "PublishedData")]
    public void Every_published_file_matches_its_schema()
    {
        var files = PublishedFiles();
        var errors = new ConcurrentBag<string>();
        var validated = 0;
        Parallel.ForEach(files, new ParallelOptions { MaxDegreeOfParallelism = Math.Min(4, Environment.ProcessorCount) }, relative =>
        {
            if (SchemaFor(relative, root: null) is null)
            {
                return;
            }

            using var document = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, relative)));
            var schema = SchemaFor(relative, document.RootElement)!;
            foreach (var error in Validators.Value[schema].Validate(document.RootElement, limit: 5))
            {
                errors.Add($"{relative} ({schema}): {error}");
            }

            Interlocked.Increment(ref validated);
        });

        Assert.True(validated > 0, "No published file found.");
        Assert.True(errors.IsEmpty, $"{errors.Count} schema errors:\n{string.Join("\n", errors.Order(StringComparer.Ordinal).Take(40))}");
    }

    [Fact]
    public void Manifests_list_their_yearly_files_exactly()
    {
        using var catalog = Read("catalog.json");
        var errors = new ConcurrentBag<string>();
        Parallel.ForEach(catalog.RootElement.GetProperty("datasets").EnumerateArray().Select(d => d.Clone()).ToList(),
            new ParallelOptions { MaxDegreeOfParallelism = Math.Min(4, Environment.ProcessorCount) }, dataset =>
            {
                var id = dataset.GetProperty("id").GetString()!;
                using var file = Read(dataset.GetProperty("observationsPath").GetString()!);
                var root = file.RootElement;
                if (root.GetProperty("datasetId").GetString() != id || root.GetProperty("version").GetString() != dataset.GetProperty("version").GetString())
                {
                    errors.Add($"{id}: the observations file names another dataset or version than the catalog");
                }

                if (!root.TryGetProperty("parts", out var parts))
                {
                    if (root.GetProperty("rows").GetArrayLength() != dataset.GetProperty("observationCount").GetInt32())
                    {
                        errors.Add($"{id}: the row count differs from the catalog's observationCount");
                    }

                    return;
                }

                var total = 0;
                foreach (var part in parts.EnumerateArray())
                {
                    var path = part.GetProperty("path").GetString()!;
                    var year = part.GetProperty("year").GetString()!;
                    var bytes = File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, path));
                    using var yearly = JsonDocument.Parse(bytes);
                    var count = part.GetProperty("observationCount").GetInt32();
                    total += count;
                    if (path != $"datasets/{id}/years/{year}.json"
                        || yearly.RootElement.GetProperty("datasetId").GetString() != id
                        || yearly.RootElement.GetProperty("year").GetString() != year
                        || yearly.RootElement.GetProperty("columns").GetRawText() != root.GetProperty("columns").GetRawText()
                        || yearly.RootElement.GetProperty("rows").GetArrayLength() != count
                        || Convert.ToHexStringLower(SHA256.HashData(bytes))[..8] != part.GetProperty("hash").GetString()
                        || yearly.RootElement.GetProperty("rows").EnumerateArray().Any(r => !r[2].GetString()!.StartsWith(year, StringComparison.Ordinal)))
                    {
                        errors.Add($"{id}: {path} does not match its manifest entry (path, dataset, year, columns, row count, hash or periods)");
                    }
                }

                if (total != dataset.GetProperty("observationCount").GetInt32())
                {
                    errors.Add($"{id}: the parts hold {total} rows, the catalog says {dataset.GetProperty("observationCount").GetInt32()}");
                }
            });

        Assert.True(errors.IsEmpty, string.Join("\n", errors.Order(StringComparer.Ordinal)));
    }

    [Fact]
    public void Overlay_features_carry_only_their_declared_properties_of_the_declared_kind()
    {
        using var catalog = Read("catalog.json");
        var errors = new List<string>();
        foreach (var overlay in catalog.RootElement.GetProperty("overlays").EnumerateArray())
        {
            var id = overlay.GetProperty("id").GetString()!;
            var kinds = overlay.GetProperty("properties").EnumerateArray()
                .ToDictionary(p => p.GetProperty("id").GetString()!, p => p.GetProperty("kind").GetString()!, StringComparer.Ordinal);
            using var file = Read(overlay.GetProperty("path").GetString()!);
            var geometry = overlay.GetProperty("geometry").GetString();
            foreach (var feature in file.RootElement.GetProperty("features").EnumerateArray())
            {
                var featureId = feature.GetProperty("id").GetString();
                var properties = feature.GetProperty("properties");
                if (properties.GetProperty("id").GetString() != featureId)
                {
                    errors.Add($"{id}/{featureId}: properties.id differs from the feature id");
                }

                var type = feature.GetProperty("geometry").GetProperty("type").GetString();
                if ((geometry == "point") != (type == "Point"))
                {
                    errors.Add($"{id}/{featureId}: a {type} in a {geometry} overlay");
                }

                foreach (var property in properties.EnumerateObject().Where(p => p.Name is not ("id" or "name")))
                {
                    JsonValueKind? expected = kinds.GetValueOrDefault(property.Name) switch
                    {
                        null => null,
                        "number" => JsonValueKind.Number,
                        _ => JsonValueKind.String,
                    };
                    if (expected is null)
                    {
                        errors.Add($"{id}/{featureId}: '{property.Name}' is not a declared property");
                    }
                    else if (property.Value.ValueKind != JsonValueKind.Null && property.Value.ValueKind != expected)
                    {
                        errors.Add($"{id}/{featureId}: '{property.Name}' is a {property.Value.ValueKind}, declared {kinds[property.Name]}");
                    }
                }

                if (errors.Count > 40)
                {
                    break;
                }
            }
        }

        Assert.True(errors.Count == 0, string.Join("\n", errors.Take(40)));
    }

    [Fact]
    public void Schema_choice_follows_the_artifact_paths()
    {
        Assert.Equal(ArtifactSchemas.Bounds, SchemaFor("geo/RO/bounds-lau.json"));
        Assert.Equal(ArtifactSchemas.Boundaries, SchemaFor("geo/RO/boundaries-nuts3.geojson"));
        Assert.Equal(ArtifactSchemas.ObservationsYear, SchemaFor("datasets/ro-x/years/2024.json"));
        Assert.Null(SchemaFor("overlays/x/tiles.pmtiles"));
        Assert.Equal(ArtifactSchemas.CatalogDescriptionsFile, SchemaFor("catalog-descriptions/ro-population.json"));
        Assert.Equal(ArtifactSchemas.CatalogDescriptionsFile, SchemaFor("catalog-descriptions/ro-population.ro.json"));
        Assert.Equal(ArtifactSchemas.Place, SchemaFor("places/RO/lau/RO_1017.json"));
        Assert.Equal(ArtifactSchemas.ContentFile, SchemaFor("content/RO.json"));
        Assert.Equal(ArtifactSchemas.ContentExamplesFile, SchemaFor("content/RO.examples.ro.json"));
        Assert.Equal(ArtifactSchemas.SearchIndexFile, SchemaFor("search/RO/features.json"));
        // The one-file examples of the contract before ADR-0065 are no longer published.
        Assert.Throws<InvalidDataException>(() => SchemaFor("content/RO.examples.json"));
        Assert.Throws<InvalidDataException>(() => SchemaFor("datasets/ro-x/extra.json"));
    }

    private static List<string> PublishedFiles() =>
        [.. Directory.EnumerateFiles(RepoPaths.PublishedData, "*", SearchOption.AllDirectories)
            .Where(f => !Path.GetFileName(f).StartsWith('.'))
            .Select(f => Path.GetRelativePath(RepoPaths.PublishedData, f).Replace('\\', '/'))
            .Order(StringComparer.Ordinal)];

    private static JsonDocument Read(string relative) => JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, relative)));

    [GeneratedRegex(@"^catalog-texts/[a-z]{2,3}(-[A-Za-z0-9]+)*(\.details)?\.json$")]
    private static partial Regex CatalogTextsPath();

    [GeneratedRegex(@"^catalog-descriptions/[a-z0-9-]+(\.[a-z]{2,3}(-[A-Za-z0-9]+)*)?\.json$")]
    private static partial Regex CatalogDescriptionsPath();

    [GeneratedRegex(@"^content/[A-Z]{2}\.json$")]
    private static partial Regex ContentPath();

    [GeneratedRegex(@"^content/[A-Z]{2}\.examples\.[a-z]{2,3}(-[A-Za-z0-9]+)*\.json$")]
    private static partial Regex ContentExamplesPath();

    [GeneratedRegex(@"^geo/[A-Z]{2}/entities\.json$")]
    private static partial Regex EntitiesPath();

    [GeneratedRegex(@"^geo/[A-Z]{2}/bounds-[a-z0-9]+\.json$")]
    private static partial Regex BoundsPath();

    [GeneratedRegex(@"^geo/[A-Z]{2}/boundaries-[a-z0-9]+\.geojson$")]
    private static partial Regex BoundariesPath();

    [GeneratedRegex(@"^datasets/[a-z0-9-]+/observations\.json$")]
    private static partial Regex ObservationsPath();

    [GeneratedRegex(@"^datasets/[a-z0-9-]+/years/[0-9]{4}\.json$")]
    private static partial Regex YearPath();

    [GeneratedRegex(@"^datasets/[a-z0-9-]+/items/[a-z0-9_]+\.[A-Za-z0-9_]+\.json$")]
    private static partial Regex ItemsPath();

    [GeneratedRegex(@"^overlays/[a-z0-9-]+/features\.geojson$")]
    private static partial Regex OverlayPath();

    [GeneratedRegex(@"^places/[A-Z]{2}/[a-z0-9]+/[A-Za-z0-9_-]+\.json$")]
    private static partial Regex PlacePath();
}
