using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Peers;

/// <summary>
/// Places like yours (ADR-0147): for each country with the written view <c>similar-places</c>, the values of its traits,
/// measures and checks over the places of the finest level every trait is published at, written to <c>peers/&lt;CC&gt;/&lt;level&gt;.json</c>.
/// The browser finds the nearest places, so a reader can leave a trait out. One report step, <c>peers</c>: a dependent of the
/// view's datasets (ADR-0034), kept when their versions, the geography, the view and the code are unchanged (ADR-0038). A
/// refused or missing figure is a warning and is left out.
/// </summary>
public sealed class PeersStep : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "peers";

    /// <summary>Info: what a country's file holds (places, periods, places with a value, size).</summary>
    public const string LevelCode = "peers.level";

    /// <summary>Warning: no places can be compared (no geography, too few places, fewer than two traits), with why.</summary>
    public const string LevelSkippedCode = "peers.level-skipped";

    /// <summary>Error: the view cannot be read. Warning: a figure of it that is not a trait or measure as the step reads them.</summary>
    public const string InvalidCode = "peers.invalid";

    /// <summary>Warning: a figure the step refuses (sensitive, modelled, categorical, a measure that is a trait, a log trait with values of 0 or less); left out.</summary>
    public const string RefusedCode = "peers.refused";

    /// <summary>Warning: a figure that is not published, could not be read or has too few values; left out.</summary>
    public const string MissingCode = "peers.missing";

    /// <summary>How many of the nearest places a place is compared with.</summary>
    public const int PeerCount = 20;

    /// <summary>The fewest traits that say what alike means.</summary>
    public const int MinTraits = 2;

    /// <summary>The most places with a value of 0 or less a trait compared on its logarithm may have; they lack the trait.</summary>
    public const int MaxWithoutLog = 5;

    /// <summary>A period counts only when it has values for at least this share of the level's places.</summary>
    public const double MinPeriodShare = 0.5;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly IReadOnlyList<ContentFileText> _files;
    private readonly IReadOnlyList<PeersView> _views;

    public PeersStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries)
        : this(store, publisher, ContentFiles.EmbeddedFiles(countries, [PeersView.FileName]))
    {
    }

    /// <param name="files">The countries' views (tests give their own).</param>
    public PeersStep(IArtifactStore store, ArtifactPublisher publisher, IReadOnlyList<ContentFileText> files)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _publisher = publisher ?? throw new ArgumentNullException(nameof(publisher));
        _files = files ?? throw new ArgumentNullException(nameof(files));
        _views = [.. files.Select(PeersView.Read)];
    }

    string IPipelineStep.Id => StepId;

    /// <summary>With the other products found by the build.</summary>
    public PipelinePhase Phase => PipelinePhase.Links;

    /// <summary>Whether any country has the view.</summary>
    public bool Active => _views.Count > 0;

    /// <summary>The folder of a country's file.</summary>
    public static string FolderOf(string countryCode) => $"peers/{countryCode}";

    /// <summary>The path of a level's file.</summary>
    public static string FileOf(string countryCode, string level) => $"{FolderOf(countryCode)}/{level}.json";

    /// <summary>The datasets the views name (ADR-0034): <c>--only &lt;one of them&gt;</c> reruns the step.</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps)
    {
        ArgumentNullException.ThrowIfNull(steps);
        var named = Datasets();
        return steps.Where(s => named.Contains(s.Id)).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
    }

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.GeographyHashes, context.Datasets), Files(context.Geographies, context.Datasets), ReadsSources: false,
            reason => context.Logger.LogInformation("Collecting what makes places alike ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The peers step failed."),
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, context.BuildTime, token))), ct);
    }

    /// <summary>The files the step writes in this build: one per country whose traits share a level.</summary>
    public IReadOnlyList<string> Files(IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        return
        [
            .. _views.Select(view => geographies.TryGetValue(view.CountryCode, out var geography)
                && FinestLevel(geography, view.Accepted(datasets, new IssueLog()).Traits.Select(t => t.Dataset)) is { } level
                    ? FileOf(view.CountryCode, level)
                    : null).OfType<string>(),
        ];
    }

    /// <summary>The finest level all the datasets are published at (the one with the most places), or null.</summary>
    public static string? FinestLevel(GeographyReference geography, IEnumerable<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(datasets);
        var shared = datasets.Select(d => d.GeoLevels.AsEnumerable()).Aggregate((IEnumerable<string>?)null, (a, b) => a?.Intersect(b, StringComparer.Ordinal) ?? b);
        return shared?.Select(level => (Level: level, Places: geography.AtLevel(level).Count())).Where(l => l.Places > 0)
            .OrderByDescending(l => l.Places).Select(l => l.Level).FirstOrDefault();
    }

    /// <summary>What the files are made from (ADR-0038): the code, the geographies, the views, their datasets' versions.</summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        ArgumentNullException.ThrowIfNull(datasets);
        var named = Datasets();
        var countries = _views.Select(v => v.CountryCode).Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(PeersStep)), string.Join(" ", countries.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}")))
        {
            Spec = ContentFiles.Hash(_files),
            Datasets = datasets.Where(d => named.Contains(d.Id)).ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
        };
    }

    /// <summary>Collects every country's values and writes its file (unless only its time would change).</summary>
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var (read, published) = (0, 0);
        foreach (var view in _views)
        {
            ct.ThrowIfCancellationRequested();
            if (view.Unreadable is { } unreadable)
            {
                issues.Error(InvalidCode, $"{unreadable} Nothing of it is used; a file published before stays.", view.CountryCode);
                continue;
            }

            var written = Country(view, geographies.GetValueOrDefault(view.CountryCode), datasets, buildTime, issues, ref read, ref published);
            foreach (var stale in _store.List(FolderOf(view.CountryCode)).Where(f => f.EndsWith(".json", StringComparison.Ordinal) && f != written))
            {
                _store.Delete(stale);
            }
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, read, published, issues.Issues);
    }

    /// <summary>Writes a country's file and returns its path; null when its traits share no level.</summary>
    private string? Country(
        PeersView view, GeographyReference? geography, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, IssueLog issues, ref int read, ref int published)
    {
        var code = view.CountryCode;
        foreach (var problem in view.Problems)
        {
            issues.Warning(InvalidCode, $"{code}: {PeersView.FileName}: {problem}: left out.", code);
        }

        var figures = view.Accepted(datasets, issues);
        if (geography is null || FinestLevel(geography, figures.Traits.Select(t => t.Dataset)) is not { } level)
        {
            issues.Warning(LevelSkippedCode, $"{code}: {(geography is null ? "no geography was loaded" : "no level has every trait")}: no places are compared.", code);
            return null;
        }

        var context = $"{code}/{level}";
        var places = geography.AtLevel(level).Select(e => e.Id).Order(StringComparer.Ordinal).ToList();
        var values = Read(level, places, figures.All, context, issues, ref read);
        List<PeerSeries> traitSeries = [.. figures.Traits.Select(t => Series(t.Figure, values)).OfType<PeerSeries>()];
        List<PeerSeries> measureSeries = [.. figures.Measures.Select(m => Series(m.Figure, values)).OfType<PeerSeries>()];
        List<PeerSeries> checkSeries = [.. figures.Checks.Select(c => Series(c.Figure, values)).OfType<PeerSeries>()];
        if (traitSeries.Count < MinTraits || places.Count <= PeerCount)
        {
            issues.Warning(LevelSkippedCode, $"{context}: {traitSeries.Count} traits and {places.Count} places (at least {MinTraits} and {PeerCount + 1} are needed): no places are compared.", context);
            (places, traitSeries, measureSeries, checkSeries) = ([], [], [], []);
        }

        List<PeerSeries> all = [.. traitSeries, .. measureSeries, .. checkSeries];
        var used = figures.All.Where(f => all.Any(s => s.Id == f.Figure.Id)).Select(f => f.Dataset);
        var path = FileOf(code, level);
        var bytes = Write(path, new PeersArtifact(
            PeersArtifact.CurrentSchemaVersion, buildTime, code, level, PeerCount, places, traitSeries, measureSeries,
            checkSeries.Count > 0 ? checkSeries : null, Credits(used, level, code, issues)));
        published += all.Sum(s => s.Values.Count(v => v is not null));
        if (all.Count > 0)
        {
            var log = figures.Traits.Where(t => t.Figure.Log).Select(t => t.Figure.Id).ToHashSet(StringComparer.Ordinal);
            var complete = Enumerable.Range(0, places.Count).Count(i => traitSeries.All(s => s.Values[i] is { } value && (value > 0 || !log.Contains(s.Id))));
            string Described(PeerSeries s) => string.Create(CultureInfo.InvariantCulture,
                $"{s.Id} {(s.FromPeriod is { } from ? $"{from} to {s.Period}" : s.Period)} ({s.Values.Count(v => v is not null)} places{(values[s.Id].Small is > 0 and var small ? $", {small} values of small groups left out" : "")})");
            issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
                $"{context}: {complete} of {places.Count} places have every trait; traits {string.Join(", ", traitSeries.Select(Described))}; measures {string.Join(", ", measureSeries.Select(Described))}; checks {string.Join(", ", checkSeries.Select(Described))}; {bytes.Length:N0} bytes."), context);
        }

        return path;
    }

    /// <summary>The figures' values by figure id, each dataset read once; a figure without values is a warning.</summary>
    private Dictionary<string, PeerValues> Read(
        string level, List<string> places, IReadOnlyList<(PeerFigure Figure, DatasetInfo Dataset)> figures, string context, IssueLog issues, ref int read)
    {
        var minPlaces = Math.Max(1, (int)Math.Ceiling(MinPeriodShare * places.Count));
        var found = new Dictionary<string, PeerValues>(StringComparer.Ordinal);
        foreach (var group in figures.GroupBy(f => f.Dataset.Id, StringComparer.Ordinal))
        {
            var dataset = group.First().Dataset;
            var wanted = group.SelectMany(f => new[] { f.Figure.IndicatorId, f.Figure.CountId }.OfType<string>().Select(id => (Id: id, f.Figure.Years)))
                .GroupBy(f => f.Id, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Max(f => f.Years), StringComparer.Ordinal);
            IReadOnlyDictionary<string, SortedDictionary<string, PeerPeriod>> periods;
            try
            {
                periods = PeerPeriods.Read(_store, dataset, wanted, level, places, minPlaces);
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                issues.Warning(MissingCode, $"{context}: {dataset.Id} could not be read ({ex.Message}): {string.Join(", ", group.Select(f => $"'{f.Figure.Id}'"))} left out.", context);
                continue;
            }

            read += periods.Values.Sum(p => p.Values.Sum(v => v.Published));
            foreach (var (figure, _) in group)
            {
                var decimals = dataset.Indicators.First(i => i.Id == figure.IndicatorId).Decimals;
                if (PeerPeriods.Values(periods[figure.IndicatorId], figure.Years, minPlaces, decimals, out var problem, figure.CountId is { } count ? periods[count] : null) is not { } values)
                {
                    issues.Warning(MissingCode, $"{context}: '{figure.Id}' ({figure.Name}) {problem}: left out.", context);
                }
                else if (figure.Log && values.Values.Count(v => v <= 0) is > MaxWithoutLog and var without)
                {
                    issues.Warning(RefusedCode, $"{context}: '{figure.Id}' ({figure.Name}) is compared on its logarithm, which {without} places with a value of 0 or less do not have (at most {MaxWithoutLog}): left out.", context);
                }
                else
                {
                    found[figure.Id] = values;
                }
            }
        }

        return found;
    }

    private static PeerSeries? Series(PeerFigure figure, Dictionary<string, PeerValues> values) =>
        values.TryGetValue(figure.Id, out var found)
            ? new PeerSeries(figure.Id, figure.DatasetId, figure.IndicatorId, found.Period, found.From, found.Values)
            : null;

    private HashSet<string> Datasets() =>
        _views.SelectMany(v => v.Figures).Select(f => f.DatasetId).ToHashSet(StringComparer.Ordinal);

    /// <summary>The credits of the datasets used (ADR-0025), with the note on values the pipeline computed at this level.</summary>
    private ArtifactCredits Credits(IEnumerable<DatasetInfo> used, string level, string countryCode, IssueLog issues)
    {
        var registry = ArtifactPublisher.Sources;
        var levelNames = _publisher.LevelNames(countryCode);
        var contents = new List<CreditContent>();
        foreach (var dataset in used.DistinctBy(d => d.Id).OrderBy(d => d.Id, StringComparer.Ordinal))
        {
            var computed = dataset.Indicators.Where(i => i.DerivedLevels.Contains(level))
                .Select(i => PublishedCredits.ComputedNote(i, levelNames)).OfType<string>().Distinct(StringComparer.Ordinal).ToList();
            foreach (var unknown in dataset.SourceIds.Where(id => registry.All(s => s.Id != id)))
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown, $"{dataset.Id} names the source '{unknown}', which is not in the source registry: the peers' credits cannot list it.");
            }

            var licence = dataset.Licence is { } l ? new LicenceRef(l.Id, l.Name, l.Url) : null;
            contents.Add(new CreditContent("dataset", dataset.Id, dataset.Title, licence,
                [.. dataset.SourceIds.Where(id => registry.Any(s => s.Id == id))], computed.Count > 0 ? computed : null));
        }

        var sources = contents.SelectMany(c => c.Sources).Distinct(StringComparer.Ordinal).Select(id => registry.First(s => s.Id == id)).ToList();
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            contents,
            PublishedCredits.Disclaimer);
    }

    /// <summary>Writes a file, unless it holds the same apart from <c>generatedAt</c>; returns the bytes the store then holds.</summary>
    private byte[] Write(string path, PeersArtifact artifact)
    {
        if (_store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<PeersArtifact>(stored, Json) is { } previous
                    && JsonSerializer.SerializeToUtf8Bytes(artifact with { GeneratedAt = previous.GeneratedAt }, Json).AsSpan().SequenceEqual(stored))
                {
                    return stored;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is simply replaced.
            }
        }

        var bytes = JsonSerializer.SerializeToUtf8Bytes(artifact, Json);
        _store.Write(path, bytes);
        return bytes;
    }
}
