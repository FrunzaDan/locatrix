using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Sources.Gisco;

/// <summary>
/// The places' centres (ADR-0105): one report step, <c>place-centres</c>, that writes <c>geo/&lt;CC&gt;/centres.json</c>
/// from the census grid and the lowest-level polygons (<see cref="PlaceCentres"/>), which the catalog's country entry names
/// (<see cref="CountryInfo.Centres"/>). A file of its own, not a member of the bounds file: the bounds are read by every
/// place page and map, the centres only by a distance search, and the boundary files stay as they are. Kept while the
/// code, the geography and the source files are unchanged (ADR-0038); unchanged content keeps its version.
/// </summary>
/// <param name="countryCode">The pack it serves, as the grid's dataset (<see cref="PopulationGridBuilder"/>).</param>
public sealed class PlaceCentresStep(IArtifactStore store, string countryCode) : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "place-centres";

    /// <summary>Warning: places without a resident in the grid, given a point inside their area instead.</summary>
    public const string UninhabitedCode = "place-centres.uninhabited";

    /// <summary>Info: how many centres, and the file's size.</summary>
    public const string SizeCode = "place-centres.size";

    private const int Decimals = 4;

    /// <summary>The published path of a country's centres, relative to the data root.</summary>
    public static string FileOf(string countryCode) => $"geo/{countryCode}/centres.json";

    string IPipelineStep.Id => StepId;

    /// <summary>With the overlays: before the full-resolution polygons, which it shares with them, are let go.</summary>
    public PipelinePhase Phase => PipelinePhase.Overlays;

    public bool Active => true;

    public IReadOnlyList<string> Files => [FileOf(countryCode)];

    /// <summary>The grid's dataset, made from the same files: when it is built again (a new grid), so are the centres.</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps)
    {
        ArgumentNullException.ThrowIfNull(steps);
        var grid = CountryIds.Of(countryCode, PopulationGridBuilder.LocalId);
        return steps.Where(s => s.Id == grid).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
    }

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        var pack = CountryPacks.Of(context.Packs, countryCode);
        var parts = new FingerprintParts(StepCode.HashOf(typeof(PlaceCentresStep)), context.GeographyHashes[countryCode]);
        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, parts, Files, ReadsSources: true,
            reason => context.Logger.LogInformation("Finding where the people of each place live ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The place centres step failed."),
            (issues, token) => RunAsync(context.Raw, pack, context.Geographies[countryCode], issues, context.BuildTime, token)), ct);
    }

    /// <summary>The country's centres when they are published.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return country.Code == countryCode && store.Read(FileOf(countryCode)) is { } bytes && Parse(bytes) is { } file
            ? country with { Centres = new PlaceCentresFile(FileOf(countryCode), file.Level, [.. file.Credits?.Sources.Select(s => s.Id) ?? []]) }
            : country;
    }

    /// <summary>Computes the centres and writes the file unless its content is unchanged.</summary>
    public async Task<BuildStepResult> RunAsync(
        IRawStore raw, ICountryPack pack, GeographyReference geography, IssueLog issues, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var timer = Stopwatch.StartNew();
        // The grid's own problems are reported under its dataset, the polygons' under the boundary level.
        var grid = await CensusGridSource.LoadAsync(raw, countryCode, new IssueLog(), ct);
        var lowest = CountryPacks.LowestLevelPolygonsOf(pack);
        var polygonIssues = new IssueLog();
        var polygons = await lowest.LoadAsync(geography, polygonIssues, ct);
        if (polygonIssues.HasErrors)
        {
            throw new InvalidDataException("The lowest-level polygons could not be loaded: " + string.Join("; ", polygonIssues.Issues.Select(i => i.Message)));
        }

        var projected = polygons.ToDictionary(p => p.Key, p => Laea3035.Project(p.Value), StringComparer.Ordinal);
        Write(PlaceCentres.Of(projected, grid.Cells), geography, lowest.SourceIds, buildTime, issues);
        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, grid.RowsRead, polygons.Count, issues.Issues);
    }

    /// <summary>Writes the centres with their credits; places without residents or without a polygon are reported.</summary>
    public void Write(
        IReadOnlyList<PlaceCentre> centres, GeographyReference geography, IReadOnlyList<string> polygonSourceIds, DateTimeOffset buildTime, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(centres);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(polygonSourceIds);
        ArgumentNullException.ThrowIfNull(issues);
        var uninhabited = centres.Where(c => !c.Inhabited).Select(c => c.PlaceId).ToList();
        if (uninhabited.Count > 0)
        {
            issues.Warning(UninhabitedCode, string.Create(CultureInfo.InvariantCulture,
                $"{uninhabited.Count} places have no resident in the census grid; their centre is a point inside their area: {string.Join(", ", uninhabited.Take(20))}."));
        }

        var placed = centres.Select(c => c.PlaceId).ToHashSet(StringComparer.Ordinal);
        var missing = geography.AtLevel(GeoLevels.Lau).Where(e => !placed.Contains(e.Id)).Select(e => e.Id).ToList();
        if (missing.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{missing.Count} places have no polygon and so no centre: {string.Join(", ", missing.Take(20))}."));
        }

        var points = centres.ToDictionary(c => c.PlaceId, c => new[] { Round(c.Longitude), Round(c.Latitude) }, StringComparer.Ordinal);
        var credits = Credits([SourceRegistry.GiscoCensusGrid.Id, .. polygonSourceIds], ArtifactPublisher.Sources, issues);
        var artifact = new PlaceCentresArtifact(PlaceCentresArtifact.CurrentSchemaVersion, "", geography.CountryCode, GeoLevels.Lau, points, credits);
        var hash = ContentHash(artifact);
        var path = FileOf(countryCode);
        var bytes = store.Read(path);
        if (bytes is null || Parse(bytes) is not { } stored || ContentHash(stored) != hash)
        {
            bytes = JsonSerializer.SerializeToUtf8Bytes(
                artifact with { Version = string.Create(CultureInfo.InvariantCulture, $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}") }, PublishedJson.Compact);
            store.Write(path, bytes);
        }

        issues.Info(SizeCode, string.Create(CultureInfo.InvariantCulture,
            $"{path}: {points.Count:N0} centres, the inhabited 1 km² cell each place's residents live closest to on average; {bytes.Length:N0} bytes."), countryCode);
    }

    private ArtifactCredits Credits(IReadOnlyList<string> sourceIds, IReadOnlyList<SourceInfo> registry, IssueLog issues) =>
        PublishedCredits.ForComputedGeography(countryCode, "The point of each place its residents live closest to", sourceIds,
            $"Centres: computed by {PublishedCredits.AppName}: the inhabited 1 km² cell with the shortest total distance to the place's residents, census grid 2021",
            registry, issues);

    /// <summary>The first 8 hex digits of the SHA-256 of a file without its version.</summary>
    private static string ContentHash(PlaceCentresArtifact artifact) =>
        Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = "" }, PublishedJson.Compact)))[..8];

    private static double Round(double degrees) => Math.Round(degrees, Decimals, MidpointRounding.AwayFromZero);

    private static PlaceCentresArtifact? Parse(byte[] bytes)
    {
        try
        {
            return JsonSerializer.Deserialize<PlaceCentresArtifact>(bytes, PublishedJson.Compact);
        }
        catch (JsonException)
        {
            return null; // An unreadable old file is replaced.
        }
    }
}
