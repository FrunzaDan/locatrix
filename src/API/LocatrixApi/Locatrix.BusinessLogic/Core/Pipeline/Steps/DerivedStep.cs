using System.Diagnostics;
using System.Security.Cryptography;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline.Steps;

/// <summary>
/// A derived dataset (ratios, ADR-0012; point counts, ADR-0045), computed from what is published now: this build's
/// version of each input, else the previous one; a point count reads a published overlay instead, and an
/// <see cref="ICountryFileBuilder"/> a country file beside its datasets (ADR-0146). A dependent of its
/// inputs (ADR-0034), kept when what it reads of them (<see cref="StepFingerprint.DatasetPart"/>,
/// <see cref="StepFingerprint.OverlayPart"/>), its code, spec and geography are unchanged (ADR-0038).
/// </summary>
public sealed class DerivedStep(IDerivedDatasetBuilder builder, SpecChecks specChecks) : IPipelineStep
{
    public string Id => builder.DatasetId;

    public PipelinePhase Phase => PipelinePhase.Derived;

    public bool Active => true;


    /// <summary>The code hash its fingerprint records: its builder's module.</summary>

    public string? CodeHash => StepCode.HashOf(builder.GetType());

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) =>
        builder.InputDatasetIds.Concat(builder is ICountryFileBuilder reader ? [reader.FileStepId] : []).ToHashSet(StringComparer.Ordinal);

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Selection.Includes(Id))
        {
            return;
        }

        var geography = context.GeographyOf(builder);
        var parts = new FingerprintParts(StepCode.HashOf(builder.GetType()), context.GeographyHashes[geography.CountryCode])
        {
            Spec = StepFingerprint.SpecHash(Id),
            Datasets = builder.InputDatasetIds.Distinct(StringComparer.Ordinal).ToDictionary(
                id => id, id => InputPart(context, id), StringComparer.Ordinal),
            Other = builder is ICountryFileBuilder reader
                ? new Dictionary<string, string>(StringComparer.Ordinal) { [reader.FilePath] = FilePart(context, reader) }
                : null,
        };
        var previousEntry = context.PreviousDataset(Id);
        var (kept, reason, runIssue) = await context.Executor.KeepAsync(Id, parts, previousEntry is null ? [] : [previousEntry.ObservationsPath], ct,
            () => context.PublishedProblem(previousEntry!), context.DatasetParts(() => previousEntry));
        context.BuiltIds.Add(Id);
        if (kept)
        {
            context.Datasets.Add(previousEntry!);
            return;
        }

        context.RanIds.Add(Id);
        var issues = new IssueLog();
        if (runIssue is not null)
        {
            issues.Info(runIssue.Code, runIssue.Message);
        }

        var timer = Stopwatch.StartNew();
        var rowsRead = 0;
        context.Logger.LogInformation("Building derived dataset {DatasetId} ({Reason})", Id, reason);
        var published = await StepExecutor.TryAsync(issues, () =>
        {
            var output = Build(context, geography, issues, ref rowsRead);
            DatasetStep.CheckDeclaredIndicators(Id, builder.IndicatorIds, output.Dataset);
            specChecks.Run(Id, output.Observations, geography, issues);
            SpecChecks.RegionsBetweenCounties(output.Dataset.Indicators, output.Observations, geography, issues);
            context.Executor.PublishDataset(Id, output, issues, timer, rowsRead, geography);
            return Task.CompletedTask;
        }, ex => context.Logger.LogError(ex, "Derived dataset {DatasetId} failed.", Id), ct);
        if (!published)
        {
            context.Executor.PublishDataset(Id, null, issues, timer, rowsRead, geography);
        }

        var publishedParts = context.DatasetParts(() => context.CurrentDataset(Id));
        context.Steps[^1] = StepExecutor.WithInputs(context.Steps[^1], parts, null, context.BuildTime,
            () => publishedParts.Hasher.Hash(publishedParts.Paths(), ct));
    }

    /// <summary>What an input adds to the fingerprint: a point count's input is an overlay, any other's a dataset; "-" when not published.</summary>
    private string InputPart(StepContext context, string id) =>
        builder is IOverlayCountBuilder
            ? context.CurrentOverlay(id) is { } overlay ? StepFingerprint.OverlayPart(overlay) : "-"
            : context.CurrentDataset(id) is { } dataset ? StepFingerprint.DatasetPart(dataset) : "-";

    /// <summary>The hash of the country file a builder reads; "-" when it is not published.</summary>
    private static string FilePart(StepContext context, ICountryFileBuilder reader) =>
        context.Publisher.ReadArtifact(reader.FilePath) is { } bytes ? Convert.ToHexStringLower(SHA256.HashData(bytes))[..16] : "-";

    /// <summary>
    /// The builder's output from the published overlay it counts, or from its published input datasets (and the country
    /// file it reads beside them).
    /// </summary>
    private DatasetBuildOutput Build(StepContext context, GeographyReference geography, IssueLog issues, ref int rowsRead)
    {
        if (builder is IOverlayCountBuilder count)
        {
            var overlay = context.CurrentOverlay(count.OverlayId)
                ?? throw new InvalidDataException($"Overlay {count.OverlayId} is not published; nothing to count.");
            var features = count.ReadFeatures(overlay, context.Publisher.ReadArtifact);
            rowsRead = features.Count;
            return count.Build(new PublishedOverlay(overlay, features), geography, issues);
        }

        var inputs = new Dictionary<string, PublishedDataset>(StringComparer.Ordinal);
        foreach (var id in builder.InputDatasetIds)
        {
            if (context.CurrentDataset(id) is { } info)
            {
                var observations = context.Publisher.ReadObservations(info);
                rowsRead += observations.Count;
                inputs[id] = new PublishedDataset(info, observations, place => geography.Matcher.ById(place)?.Level);
            }
        }

        if (builder is ICountryFileBuilder reader)
        {
            var file = context.Publisher.ReadArtifact(reader.FilePath)
                ?? throw new InvalidDataException($"{reader.FilePath} (step {reader.FileStepId}) is not published; nothing to compute from.");
            return reader.Build(inputs, file, geography, issues);
        }

        return builder.Build(inputs, issues);
    }
}
