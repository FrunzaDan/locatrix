using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline.Steps;

/// <summary>
/// A country's place files (ADR-0037): one per place, from every published dataset, written by the registered
/// <see cref="IPlaceFilesWriter"/> (the <c>Products/Places</c> module); a dependent of every dataset and
/// boundary level. When the step does not run or fails, the catalog keeps the previous files' entry and the report its
/// step. Incremental unless <c>--only</c> names the step: only the datasets built in this run (and changed ones) are
/// recomputed.
/// </summary>
public sealed class PlacesStep(ICountryPack pack, IPlaceFilesWriter placeFiles, string id) : IPipelineStep
{
    /// <summary>The place-file step's id and kind (ADR-0037).</summary>
    public const string Kind = "places";

    public string Id => id;

    public PipelinePhase Phase => PipelinePhase.Places;

    public bool Active => true;


    /// <summary>The code hash its fingerprint records: the place-file writer's module.</summary>

    public string? CodeHash => StepCode.HashOf(placeFiles.GetType());

    /// <summary>Every dataset and boundary level of every country.</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) =>
        steps.Where(s => s.Phase is PipelinePhase.Datasets or PipelinePhase.Derived or PipelinePhase.Boundaries)
            .Select(s => s.Id).ToHashSet(StringComparer.Ordinal);

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        context.PlaceFiles[pack.Code] = context.Previous?.Countries.FirstOrDefault(c => c.Code == pack.Code)?.Places;
        if (!context.Executor.SelectOrCarry(Id))
        {
            return;
        }

        var previousPlaces = context.PlaceFiles[pack.Code];
        var boundaries = context.BoundariesOf(pack.Code).ToCountryBoundaries();
        // ADR-0038: the same dataset versions, boundary levels, geography and code keep the place files.
        var parts = Fingerprint(StepCode.HashOf(placeFiles.GetType()), context.GeographyHashes[pack.Code], context.Datasets, boundaries,
            level => context.BoundaryVersion(pack, level), context.BuildTime);
        await context.Executor.KeepOrRunAsync(new StepWork(
            Id, Kind, parts, previousPlaces is null ? [] : [$"{previousPlaces.Path}/{Domain.Geography.GeoLevels.Country}/{pack.Code}.json"], ReadsSources: false,
            reason => context.Logger.LogInformation("Writing place files of {Country} ({Reason})", pack.Code, reason),
            ex => context.Logger.LogError(ex, "Place files of {Country} failed.", pack.Code),
            (issues, token) => Task.FromResult(Run(context, boundaries, issues, token)))
        {
            // Every place file and the file they share, not only the country one listed above (ADR-0038, 2026-12-14 amendment): as published now.
            AllFiles = () => context.PlaceFiles[pack.Code] is { } files
                ? [.. files.Levels.SelectMany(level => context.Publisher.ListArtifacts($"{files.Path}/{level}")), .. files.Contents is null ? [] : new[] { files.Contents }]
                : [],
        }, ct);
    }

    private BuildStepResult Run(StepContext context, CountryBoundaries boundaries, IssueLog issues, CancellationToken ct)
    {
        var timer = System.Diagnostics.Stopwatch.StartNew();
        var result = placeFiles.Build(new PlaceFilesInput(
            context.Geographies[pack.Code], context.Datasets, boundaries.Files, pack.PopulationIndicators,
            ArtifactPublisher.Sources, context.Publisher.LevelNames(pack.Code), context.BuildTime,
            Rebuilt: context.Options.Force || context.Options.OnlyIds?.Contains(Id) == true ? null : context.RanIds,
            Code: StepCode.HashOf(placeFiles.GetType())), issues, ct);
        if (result is not null && !issues.HasErrors)
        {
            context.PlaceFiles[pack.Code] = result.Files;
            var count = result.Written + result.Unchanged;
            issues.Info("places.files",
                $"{count} place files: {result.Written} written, {result.Unchanged} unchanged, {result.Removed} removed; " +
                $"{result.TotalBytes / (1024.0 * 1024.0):0.0} MB in all with the shared contents, the largest {result.Largest.Path} ({result.Largest.Bytes / 1024} KB).");
            if (result.TotalBytes > placeFiles.WarnBytes)
            {
                issues.Warning("places.size",
                    $"The place files take {result.TotalBytes / (1024 * 1024)} MB, above {placeFiles.WarnBytes / (1024 * 1024)} MB (ADR-0037).");
            }
        }

        return new BuildStepResult(Id, Kind,
            issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published,
            context.BuildTime, timer.ElapsedMilliseconds, result?.ValuesRead ?? 0, issues.HasErrors ? 0 : (result?.Written ?? 0) + (result?.Unchanged ?? 0), issues.Issues);
    }

    /// <summary>
    /// What the place files read besides the code and the geography: every catalog dataset's version and status, and each
    /// boundary level's file with the version of its published bytes (<see cref="StepContext.BoundaryVersion"/>; a level
    /// whose step recorded none is "unknown", which rebuilds).
    /// </summary>
    private static FingerprintParts Fingerprint(
        string code, string geographyHash, IReadOnlyList<DatasetInfo> datasets, CountryBoundaries boundaries, Func<string, string?> boundaryHash,
        DateTimeOffset buildTime) =>
        new(code, geographyHash)
        {
            Datasets = datasets.ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
            Other = boundaries.Files.ToDictionary(
                f => $"boundaries-{f.Key}", f => $"{f.Value} {boundaryHash(f.Key) ?? $"unknown {buildTime:O}"}", StringComparer.Ordinal),
        };
}
