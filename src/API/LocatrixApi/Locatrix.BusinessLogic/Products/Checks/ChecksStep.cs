using System.Diagnostics;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Checks;

/// <summary>
/// The two-source checks (ADR-0042): each pack's <see cref="ICountryPack.ChecksFile"/>, run over the published datasets
/// it names, written to <c>checks.json</c> with one <c>info</c> issue per finding (code <c>two-source</c>). One report
/// step, <c>checks</c>: a dependent of the datasets it reads (ADR-0034), kept when their versions, the checks files and
/// the code are unchanged (ADR-0038). A missing input is a warning and its check is skipped, never a silent pass.
/// </summary>
/// <remarks>
/// The checks files are read when the pipeline is put together: a bad file stops the build at start-up, naming it
/// (exit 2), like a bad dataset spec file.
/// </remarks>
public sealed class ChecksStep : IPipelineStep, IInputCheckedStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "checks";

    /// <summary>The published file, at the data root.</summary>
    public const string FileName = "checks.json";

    /// <summary>Info issue per finding.</summary>
    public const string FindingCode = "two-source";

    /// <summary>Warning: a check's input is not published (or has no values at the level, or no period to compare); skipped.</summary>
    public const string MissingCode = "two-source.missing_input";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly string _specHash;

    public ChecksStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries)
        : this(store, publisher, ChecksLoader.EmbeddedFiles(countries ?? throw new ArgumentNullException(nameof(countries))))
    {
    }

    /// <param name="files">The checks files to run (tests give their own).</param>
    public ChecksStep(IArtifactStore store, ArtifactPublisher publisher, IReadOnlyList<ChecksFileText> files)
    {
        ArgumentNullException.ThrowIfNull(files);
        _store = store;
        _publisher = publisher;
        Declarations = ChecksLoader.Load(files, TextTranslations.EmbeddedLanguages);
        _specHash = ChecksLoader.Hash(files);
    }

    /// <summary>Every declared check, in file order.</summary>
    public IReadOnlyList<CheckDeclaration> Declarations { get; }

    /// <summary>The datasets the checks read.</summary>
    public IReadOnlySet<string> InputDatasetIds =>
        Declarations.SelectMany(c => new[] { c.A.DatasetId, c.B.DatasetId }).ToHashSet(StringComparer.Ordinal);

    /// <summary>Each check's two sides name a buildable dataset and indicator (<see cref="ChecksLoader.CheckInputs"/>).</summary>
    public void CheckInputs(IReadOnlyDictionary<string, IReadOnlyCollection<string>> buildable) =>
        ChecksLoader.CheckInputs(Declarations, buildable);

    string IPipelineStep.Id => StepId;

    public PipelinePhase Phase => PipelinePhase.Checks;

    /// <summary>Whether any country declares a check.</summary>
    public bool Active => Declarations.Count > 0;

    /// <summary>The datasets the checks read (ADR-0034).</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => InputDatasetIds;

    /// <summary>Not selected, its step is carried; kept when its inputs are unchanged (ADR-0038); otherwise run.</summary>
    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.GeographyHashes, context.Datasets), [FileName], ReadsSources: false,
            reason => context.Logger.LogInformation("Running the two-source checks ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The two-source checks failed."),
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, context.BuildTime, token))), ct);
    }

    /// <summary>
    /// What <c>checks.json</c> is made from (ADR-0038): the checks code, the geography of every country with checks, the
    /// checks files, and the version and status of each input dataset ("-" when it is not in the catalog).
    /// </summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        ArgumentNullException.ThrowIfNull(datasets);
        var countries = Declarations.Select(c => c.CountryCode).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(ChecksStep)), string.Join(" ", countries.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}")))
        {
            Spec = _specHash,
            Datasets = InputDatasetIds.ToDictionary(
                id => id, id => datasets.FirstOrDefault(d => d.Id == id) is { } d ? StepFingerprint.DatasetPart(d) : "-", StringComparer.Ordinal),
        };
    }

    /// <summary>
    /// Runs every check over the published datasets and writes <c>checks.json</c> (unless only its time would change).
    /// Never throws for a missing input: that check is skipped with a warning.
    /// </summary>
    /// <param name="geographies">Country code → its geography (the level of each place).</param>
    /// <param name="datasets">The catalog's datasets as this build publishes them (built, kept or carried over).</param>
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var observations = new Dictionary<string, IReadOnlyList<Domain.Observations.Observation>>(StringComparer.Ordinal);
        var levels = geographies.ToDictionary(
            g => g.Key, g => g.Value.Entities.ToDictionary(e => e.Id, e => e.Level, StringComparer.Ordinal), StringComparer.Ordinal);
        var findings = new List<(CheckDeclaration Check, CheckFinding Finding)>();
        // Only what some check compares is held: a dataset can have a hundred indicators and millions of rows.
        var compared = Declarations.SelectMany(c => new[] { c.A, c.B })
            .GroupBy(s => s.DatasetId, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.SelectMany(s => s.Indicators).ToHashSet(StringComparer.Ordinal), StringComparer.Ordinal);
        var rowsRead = 0;
        foreach (var check in Declarations)
        {
            ct.ThrowIfCancellationRequested();
            if (!levels.TryGetValue(check.CountryCode, out var levelOf))
            {
                Skip(issues, check, $"no geography of {check.CountryCode} was loaded");
                continue;
            }

            var sides = new List<IReadOnlyDictionary<string, IReadOnlyDictionary<string, double>>>();
            foreach (var (role, side) in new[] { ("A", check.A), ("B", check.B) })
            {
                var dataset = datasets.FirstOrDefault(d => d.Id == side.DatasetId && d.Status != DatasetStatus.Failed);
                if (dataset is null)
                {
                    Skip(issues, check, $"side {role}, dataset {side.DatasetId}, is not published");
                    break;
                }

                var missing = side.Indicators.Where(i => dataset.Indicators.All(d => d.Id != i)).ToList();
                if (missing.Count > 0)
                {
                    Skip(issues, check, $"side {role}, dataset {side.DatasetId}, has no indicator {string.Join(", ", missing)}");
                    break;
                }

                if (!observations.TryGetValue(dataset.Id, out var rows))
                {
                    try
                    {
                        rows = _publisher.ReadObservations(dataset, compared[dataset.Id]);
                    }
                    catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException)
                    {
                        Skip(issues, check, $"side {role}, dataset {side.DatasetId}, could not be read ({ex.Message})");
                        break;
                    }

                    observations[dataset.Id] = rows;
                    rowsRead += dataset.ObservationCount;
                }

                var values = TwoSourceCheck.SideValues(side, rows, check.Level, id => levelOf.GetValueOrDefault(id));
                if (values.Count == 0)
                {
                    Skip(issues, check, $"side {role}, {side}, has no values per {check.Level}");
                    break;
                }

                sides.Add(values);
            }

            if (sides.Count < 2)
            {
                continue;
            }

            if (TwoSourceCheck.Periods(check.Periods, sides[0].Keys.ToList(), sides[1].Keys.ToList()) is not { } periods)
            {
                Skip(issues, check, $"the two sides share no period per {check.Level} (rule {check.Periods})");
                continue;
            }

            var (periodA, periodB) = periods;
            var finding = TwoSourceCheck.Run(check, periodA, sides[0][periodA], periodB, sides[1][periodB]);
            issues.Info(FindingCode, TwoSourceCheck.Words(finding), check.Id);
            findings.Add((check, finding));
        }

        var artifact = new ChecksArtifact(
            ChecksArtifact.CurrentSchemaVersion, buildTime, [.. findings.Select(f => f.Finding)],
            Credits(findings.Select(f => f.Finding), datasets, issues),
            Texts(findings.Select(f => f.Check)));
        Write(artifact);
        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, rowsRead, findings.Count, issues.Issues);
    }

    /// <summary>
    /// The credits of every compared dataset (ADR-0025): its sources, own licence and, where the check's level is one the
    /// pipeline computed for it, the note saying so.
    /// </summary>
    private ArtifactCredits Credits(IEnumerable<CheckFinding> findings, IReadOnlyList<DatasetInfo> datasets, IssueLog issues)
    {
        var registry = ArtifactPublisher.Sources;
        var contents = new List<CreditContent>();
        foreach (var group in findings
                     .SelectMany(f => new[] { (f.A, f.Level, f.CountryCode), (f.B, f.Level, f.CountryCode) })
                     .GroupBy(s => s.Item1.DatasetId, StringComparer.Ordinal))
        {
            var dataset = datasets.First(d => d.Id == group.Key && d.Status != DatasetStatus.Failed);
            var levelNames = _publisher.LevelNames(group.First().CountryCode);
            var computed = group
                .SelectMany(s => ((IEnumerable<string>)[s.Item1.IndicatorId, .. s.Item1.Plus ?? []]).Select(i => (Indicator: i, s.Level)))
                .Distinct()
                .Select(s => dataset.Indicators.First(i => i.Id == s.Indicator) is var indicator && indicator.DerivedLevels.Contains(s.Level)
                    ? PublishedCredits.ComputedNote(indicator, levelNames)
                    : null)
                .OfType<string>()
                .Distinct(StringComparer.Ordinal)
                .ToList();
            foreach (var unknown in dataset.SourceIds.Where(id => registry.All(s => s.Id != id)))
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown,
                    $"{dataset.Id} names the source '{unknown}', which is not in the source registry: checks.json's credits cannot list it.");
            }

            var licence = dataset.Licence is { } l ? new LicenceRef(l.Id, l.Name, l.Url) : null;
            contents.Add(new CreditContent("dataset", dataset.Id, dataset.Title, licence,
                [.. dataset.SourceIds.Where(id => registry.Any(s => s.Id == id))], computed.Count > 0 ? computed : null));
        }

        var sources = contents.SelectMany(c => c.Sources).Distinct(StringComparer.Ordinal)
            .Select(id => registry.First(s => s.Id == id)).ToList();
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            contents,
            PublishedCredits.Disclaimer);
    }

    /// <summary>language → English → translation of the findings' titles and descriptions (ADR-0029); null when none.</summary>
    private static Dictionary<string, IReadOnlyDictionary<string, string>>? Texts(IEnumerable<CheckDeclaration> checks)
    {
        var texts = checks.SelectMany(c => c.Translations)
            .GroupBy(t => t.Language, StringComparer.Ordinal)
            .ToDictionary(
                g => g.Key,
                g => (IReadOnlyDictionary<string, string>)g.DistinctBy(t => t.English, StringComparer.Ordinal)
                    .ToDictionary(t => t.English, t => t.Translation, StringComparer.Ordinal),
                StringComparer.Ordinal);
        return texts.Count == 0 ? null : texts;
    }

    /// <summary>Writes the file, unless it holds the same apart from <c>generatedAt</c> (no churn on an unchanged rerun).</summary>
    private void Write(ChecksArtifact artifact)
    {
        if (_store.Read(FileName) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<ChecksArtifact>(stored, Json) is { } previous
                    && JsonSerializer.SerializeToUtf8Bytes(artifact with { GeneratedAt = previous.GeneratedAt }, Json).AsSpan().SequenceEqual(stored))
                {
                    return;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is simply replaced.
            }
        }

        _store.Write(FileName, JsonSerializer.SerializeToUtf8Bytes(artifact, Json));
    }

    private static void Skip(IssueLog issues, CheckDeclaration check, string why) =>
        issues.Warning(MissingCode, $"Check {check.Id} skipped: {why}. Nothing is said about these two sources in this build.", check.Id);
}
