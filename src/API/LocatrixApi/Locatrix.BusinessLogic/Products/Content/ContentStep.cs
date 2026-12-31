using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Content;

/// <summary>
/// Country content as published data (ADR-0063): each pack's <see cref="ICountryPack.ContentFolder"/>
/// (<c>dashboard.json</c>, <c>correlations.json</c>, <c>groups.json</c>, <c>gaps.json</c>, <c>clusters.json</c>, <c>standouts.json</c>, <c>relations.json</c>, <c>distances.json</c>, <c>events.json</c>, <c>views/*.json</c>), every id checked against this build's catalog
/// as scenes are (ADR-0043; the views' map layers against the overlays and live layers, ADR-0117), written to <c>content/&lt;CC&gt;.json</c> and, per catalog language,
/// <c>content/&lt;CC&gt;.examples.&lt;language&gt;.json</c> (ADR-0065: plain texts, so a tab reads its language only); the
/// catalog's country entry names the first, the first names the others. An entry with a problem (an unknown dataset, indicator, level or period, a
/// missing text) is left out and reported as an error naming it, never published broken and never dropped silently.
/// One report step, <c>content</c>: a dependent of the datasets it names (ADR-0034), kept when their versions, the files
/// and the code are unchanged (ADR-0038).
/// </summary>
public sealed partial class ContentStep : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "content";

    /// <summary>Error: a content file that cannot be read, or an entry left out.</summary>
    public const string InvalidCode = "content.invalid";

    /// <summary>Warning: a count whose map layer does not show what it counts is left out of <c>count-layers</c> (ADR-0120).</summary>
    public const string CountLayerCode = "content.count-layer";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private readonly IArtifactStore _store;
    private readonly IReadOnlyList<ICountryPack> _packs;
    private readonly IReadOnlyList<ContentFileText> _files;
    private readonly IReadOnlyList<string> _languages;
    private readonly string _hash;

    public ContentStep(IArtifactStore store, IEnumerable<ICountryPack> packs)
        : this(store, packs, ContentFiles.EmbeddedFiles(packs ?? throw new ArgumentNullException(nameof(packs))))
    {
    }

    /// <param name="files">The content files (tests give their own).</param>
    /// <param name="languages">
    /// The catalog's languages, English first: every text needs each, and the examples are published once per language
    /// (default: English and the embedded translations' languages, <see cref="TextTranslations.EmbeddedLanguages"/>).
    /// </param>
    public ContentStep(
        IArtifactStore store, IEnumerable<ICountryPack> packs, IReadOnlyList<ContentFileText> files, IReadOnlyList<string>? languages = null)
    {
        ArgumentNullException.ThrowIfNull(packs);
        ArgumentNullException.ThrowIfNull(files);
        _store = store;
        _packs = [.. packs];
        _files = files;
        _languages = languages ?? [LocalisedText.English, .. TextTranslations.EmbeddedLanguages];
        _hash = ContentFiles.Hash(files);
    }

    string IPipelineStep.Id => StepId;

    public PipelinePhase Phase => PipelinePhase.Content;

    /// <summary>Whether any country has content files.</summary>
    public bool Active => _files.Count > 0;

    /// <summary>The country codes with content files.</summary>
    public IReadOnlyList<string> CountryCodes => [.. _files.Select(f => f.CountryCode).Distinct(StringComparer.Ordinal)];

    /// <summary>The published path of a country's content, relative to the data root.</summary>
    public static string FilePath(string countryCode) => $"content/{countryCode}.json";

    /// <summary>The published path of a country's example questions in one language (ADR-0065).</summary>
    public static string ExamplesPath(string countryCode, string language) => $"content/{countryCode}.examples.{language}.json";

    /// <summary>The files the step publishes (what a kept step must still find).</summary>
    public IReadOnlyList<string> Files =>
    [
        .. CountryCodes.SelectMany(code => HasExamples(code)
            ? [FilePath(code), .. _languages.Select(language => ExamplesPath(code, language))]
            : new[] { FilePath(code) }),
    ];

    /// <summary>Every dataset an entry names (ADR-0034): a rebuilt dataset reruns the step.</summary>
    public IReadOnlySet<string> InputDatasetIds => InputIds();

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) =>
        InputDatasetIds.Union(InputLayerIds()).ToHashSet(StringComparer.Ordinal);

    /// <summary>Not selected, its step is carried; kept when its inputs are unchanged (ADR-0038); otherwise run.</summary>
    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.Datasets, context.Overlays), Files, ReadsSources: false,
            reason => context.Logger.LogInformation("Publishing the country content ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The country content step failed."),
            (_, _) => Task.FromResult(Run(context.Datasets, context.BuildTime, context.Overlays))), ct);
    }

    /// <summary>The country's content file when one is published.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return CountryCodes.Contains(country.Code) && publisher.Exists(FilePath(country.Code))
            ? country with { Content = FilePath(country.Code) }
            : country;
    }

    /// <summary>
    /// What the files are made from (ADR-0038): the step's code, the content files, and the version and status of each
    /// dataset an entry names ("-" when it is not in the catalog), and which of the named map layers are published.
    /// </summary>
    public FingerprintParts Fingerprint(IReadOnlyList<DatasetInfo> datasets, IReadOnlyList<OverlayInfo>? overlays = null)
    {
        ArgumentNullException.ThrowIfNull(datasets);
        var named = InputLayerIds();
        // The points of a count's layers are read (ADR-0120): a new version of one reruns the step. Of the others only the id counts.
        var read = InputLayerIds(CountLayers.ViewId);
        var layers = (overlays ?? []).Where(o => named.Contains(o.Id) && o.Status != DatasetStatus.Failed)
            .Select(o => read.Contains(o.Id) ? $"{o.Id}@{o.Version}" : o.Id).Order(StringComparer.Ordinal);
        return new FingerprintParts(
            StepCode.HashOf(typeof(ContentStep)),
            $"{string.Join(" ", CountryCodes)} {string.Join(" ", _languages)} {string.Join(" ", layers)}".TrimEnd())
        {
            Spec = _hash,
            Datasets = InputDatasetIds.ToDictionary(
                id => id, id => datasets.FirstOrDefault(d => d.Id == id) is { } d ? StepFingerprint.DatasetPart(d) : "-", StringComparer.Ordinal),
        };
    }

    /// <summary>
    /// Checks every country's content against <paramref name="datasets"/> and <paramref name="overlays"/> (null: no map
    /// layer is published) and writes its files.
    /// </summary>
    public BuildStepResult Run(IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, IReadOnlyList<OverlayInfo>? overlays = null)
    {
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var read = 0;
        var published = 0;
        foreach (var code in CountryCodes)
        {
            var pack = CountryPacks.Of(_packs, code);
            var catalog = new ContentCatalog(
                code, [.. pack.Levels(new Dictionary<string, string>()).Select(l => l.Id)], datasets, _languages,
                [.. (overlays ?? []).Where(o => o.CountryCode == code && o.Status != DatasetStatus.Failed).Select(o => o.Id)],
                [.. pack.LiveLayers.Select(l => l.Id)], PlaceLevels(code));
            var countLayers = new CountLayers(
                _store, datasets, [.. (overlays ?? []).Where(o => o.CountryCode == code && o.Status != DatasetStatus.Failed)]);
            var (content, examples, entries, kept) = Build(code, catalog, countLayers, issues);
            read += entries;
            published += kept;
            Write(FilePath(code), content, buildTime);
            foreach (var file in examples)
            {
                Write(ExamplesPath(code, file.Language), file, buildTime);
            }

            RemoveOtherExampleFiles(code, [.. examples.Select(e => ExamplesPath(code, e.Language))]);
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, read, published, issues.Issues);
    }

    /// <summary>
    /// One country's content: the entries that pass every check, the examples once per language (none when the country
    /// has no example files); the count of entries read and published.
    /// </summary>
    private (CountryContentArtifact Content, IReadOnlyList<ContentExamplesArtifact> Examples, int Read, int Published) Build(
        string code, ContentCatalog catalog, CountLayers countLayers, IssueLog issues)
    {
        var files = _files.Where(f => f.CountryCode == code).ToList();
        var counter = new EntryCounter(issues);
        var dashboard = Load<DashboardContentFile>(files, ContentFiles.Dashboard, issues);
        var correlations = Load<CorrelationsContentFile>(files, ContentFiles.Correlations, issues);
        var groups = Load<GroupsContentFile>(files, ContentFiles.Groups, issues);
        var gaps = Load<GapsContentFile>(files, ContentFiles.Gaps, issues);
        var clusters = Load<ClustersContentFile>(files, ContentFiles.Clusters, issues);
        var standouts = Load<StandoutsContentFile>(files, ContentFiles.Standouts, issues);
        var relations = Load<RelationsContentFile>(files, ContentFiles.Relations, issues);
        var distances = Load<DistancesContentFile>(files, ContentFiles.Distances, issues);
        var events = Load<EventsContentFile>(files, ContentFiles.Events, issues);
        var dashboardPath = $"{files[0].Path[..files[0].Path.LastIndexOf('/')]}/{ContentFiles.Dashboard}";

        var plurals = counter.Words(dashboardPath, "level plural", dashboard?.LevelPlurals, catalog);
        var coverage = counter.Words(dashboardPath, "coverage label", dashboard?.CoverageLabels, catalog);
        var collation = dashboard?.Collation;
        if (collation is not null && !CollationRegex().IsMatch(collation))
        {
            issues.Error(InvalidCode, $"Content file {dashboardPath}: collation '{collation}' is not a BCP 47 language tag; the default order is used.");
            collation = null;
        }

        var hasExamples = correlations is not null || groups is not null || gaps is not null
            || clusters is not null || standouts is not null || relations is not null || distances is not null;
        var content = new CountryContentArtifact(
            CountryContentArtifact.CurrentSchemaVersion, "", code, collation, plurals, coverage.Count == 0 ? null : coverage,
            counter.Keep(dashboardPath, "KPI", dashboard?.Kpis, (k, i) => $"{i + 1} ({k.Ref.DatasetId}/{k.Ref.IndicatorId})", k => ContentChecks.Problems(k, catalog)),
            counter.Keep(dashboardPath, "ranking", dashboard?.Rankings, (r, i) => $"{i + 1} ({r.Ref.DatasetId}/{r.Ref.IndicatorId})", r => ContentChecks.Problems(r, catalog)),
            hasExamples ? _languages.ToDictionary(l => l, l => ExamplesPath(code, l), StringComparer.Ordinal) : null,
            // The key events (ADR-0093) are an additive optional member of contract v4 (ADR-0070): left out without a file.
            events is null
                ? null
                : [.. counter.KeepExamples(files, ContentFiles.Events, events.Events, e => e.Id, e => ContentChecks.Problems(e, catalog), "event")
                    .OrderBy(e => e.Date, StringComparer.Ordinal)],
            Views(files, catalog, countLayers, counter, issues));
        if (!hasExamples)
        {
            return (content, [], counter.Read, counter.Published);
        }

        var keptCorrelations = counter.KeepExamples(files, ContentFiles.Correlations, correlations?.Correlations, e => e.Id, e => ContentChecks.Problems(e, catalog));
        var keptGroups = counter.KeepExamples(files, ContentFiles.Groups, groups?.Groups, e => e.Id, e => ContentChecks.Problems(e, catalog));
        var keptGaps = counter.KeepExamples(files, ContentFiles.Gaps, gaps?.Gaps, e => e.Id, e => ContentChecks.Problems(e, catalog));

        var keptClusters = counter.KeepExamples(files, ContentFiles.Clusters, clusters?.Clusters, e => e.Id, e => ContentChecks.Problems(e, catalog));
        var keptStandouts = counter.KeepExamples(files, ContentFiles.Standouts, standouts?.Standouts, e => e.Id, e => ContentChecks.Problems(e, catalog));
        var keptRelations = counter.KeepExamples(files, ContentFiles.Relations, relations?.Relations, e => e.Id, e => ContentChecks.Problems(e, catalog));
        var keptDistances = counter.KeepExamples(files, ContentFiles.Distances, distances?.Distances, e => e.Id, e => ContentChecks.Problems(e, catalog));

        // The lists from Gaps on are additive optional members (ADR-0070): each is written when the country has its file,
        // left out otherwise, so a country without one publishes the examples file as before.
        var examples = _languages.Select(language => new ContentExamplesArtifact(
            ContentExamplesArtifact.CurrentSchemaVersion, "", code, language,
            [.. keptCorrelations.Select(e => e.In(language))], [.. keptGroups.Select(e => e.In(language))],
            gaps is null ? null : [.. keptGaps.Select(e => e.In(language))],
            clusters is null ? null : [.. keptClusters.Select(e => e.In(language))],
            standouts is null ? null : [.. keptStandouts.Select(e => e.In(language))],
            relations is null ? null : [.. keptRelations.Select(e => e.In(language))],
            distances is null ? null : [.. keptDistances.Select(e => e.In(language))])).ToList();
        return (content, examples, counter.Read, counter.Published);
    }

    /// <summary>The level of each published place, read only when a view names places (ADR-0145); null: no view does.</summary>
    private Dictionary<string, string>? PlaceLevels(string code)
    {
        if (!_files.Any(f => f.CountryCode == code && ContentFiles.ViewIdOf(f) is not null && f.Json.Contains("\"places\"", StringComparison.Ordinal))
            || _store.Read($"geo/{code}/entities.json") is not { } stored)
        {
            return null;
        }

        using var document = JsonDocument.Parse(stored);
        return document.RootElement.GetProperty("entities").EnumerateArray()
            .ToDictionary(e => e.GetProperty("id").GetString()!, e => e.GetProperty("level").GetString()!, StringComparer.Ordinal);
    }

    /// <summary>The written views (ADR-0104) without a problem; one with a problem is left out whole. Null without view files.</summary>
    private static List<ContentView>? Views(
        IReadOnlyList<ContentFileText> files, ContentCatalog catalog, CountLayers countLayers, EntryCounter counter, IssueLog issues)
    {
        var views = files.Where(f => ContentFiles.ViewIdOf(f) is not null).ToList();
        return views.Count == 0
            ? null
            : [.. views.SelectMany(file => counter.Keep<ContentView>(
                file.Path, "view", Load<ViewContentFile>(file, issues) is { } v ? [new(ContentFiles.ViewIdOf(file)!, v.Figures, v.Texts)] : [],
                (v, _) => $"'{v.Id}'", v => ContentChecks.Problems(v, catalog)))
                .Select(v => v.Id == CountLayers.ViewId ? Held(v, countLayers, issues) : v)];
    }

    /// <summary>The counts whose layers do show what they count (ADR-0120); each other one is left out alone and reported.</summary>
    private static ContentView Held(ContentView view, CountLayers countLayers, IssueLog issues) => view with
    {
        Figures =
        [
            .. view.Figures.Where(figure =>
            {
                var problems = countLayers.Problems(figure).ToList();
                if (problems.Count > 0)
                {
                    issues.Warning(CountLayerCode, $"The count '{figure.Id}' gets no link to the map: {string.Join("; ", problems)}.");
                }

                return problems.Count == 0;
            }),
        ],
    };

    private static T? Load<T>(IReadOnlyList<ContentFileText> files, string name, IssueLog issues)
        where T : class =>
        files.FirstOrDefault(f => ContentFiles.NameOf(f) == name && ContentFiles.ViewIdOf(f) is null) is { } file ? Load<T>(file, issues) : null;

    private static T? Load<T>(ContentFileText file, IssueLog issues)
        where T : class
    {
        try
        {
            return ContentFiles.Read<T>(file);
        }
        catch (InvalidDataException ex)
        {
            issues.Error(InvalidCode, $"{ex.Message} Nothing of it is published.");
            return null;
        }
    }

    /// <summary>Writes a file unless its content is as published (then its version stays).</summary>
    private void Write<T>(string path, T artifact, DateTimeOffset buildTime)
        where T : class
    {
        var hash = Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(artifact, Json)))[..8];
        if (_store.Read(path) is { } stored)
        {
            try
            {
                using var previous = JsonDocument.Parse(stored);
                var version = previous.RootElement.GetProperty("version").GetString() ?? "";
                if (version.EndsWith($"-{hash}", StringComparison.Ordinal))
                {
                    return;
                }
            }
            catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException)
            {
                // An unreadable old file is replaced.
            }
        }

        var versioned = artifact switch
        {
            CountryContentArtifact c => (object)(c with { Version = string.Create(CultureInfo.InvariantCulture, $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}") }),
            ContentExamplesArtifact e => e with { Version = string.Create(CultureInfo.InvariantCulture, $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}") },
            _ => throw new ArgumentException($"Not a content artifact: {typeof(T).Name}.", nameof(artifact)),
        };
        _store.Write(path, JsonSerializer.SerializeToUtf8Bytes(versioned, versioned.GetType(), Json));
    }

    /// <summary>
    /// Deletes the country's example files this run did not write: the one-file <c>content/&lt;CC&gt;.examples.json</c> of
    /// the contract before ADR-0065, a language no longer published, all of them when the country has no examples.
    /// </summary>
    private void RemoveOtherExampleFiles(string code, IReadOnlyCollection<string> written)
    {
        var prefix = $"content/{code}.examples.";
        foreach (var path in _store.List("content").Where(p => p.StartsWith(prefix, StringComparison.Ordinal) && !written.Contains(p)))
        {
            _store.Delete(path);
        }
    }

    private bool HasExamples(string code) =>
        _files.Any(f => f.CountryCode == code && ContentFiles.NameOf(f) is ContentFiles.Correlations or ContentFiles.Groups or ContentFiles.Gaps
            or ContentFiles.Clusters or ContentFiles.Standouts or ContentFiles.Relations or ContentFiles.Distances);

    /// <summary>Every map layer a view names, or the view <paramref name="viewId"/> alone.</summary>
    private HashSet<string> InputLayerIds(string? viewId = null)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var file in _files.Where(f => ContentFiles.ViewIdOf(f) is { } id && (viewId is null || id == viewId)))
        {
            try
            {
                ids.UnionWith(ContentFiles.Read<ViewContentFile>(file).Figures.SelectMany(f => f.Layers ?? []));
            }
            catch (InvalidDataException)
            {
                // Reported when the step runs.
            }
        }

        return ids;
    }

    private HashSet<string> InputIds()
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var file in _files)
        {
            try
            {
                if (ContentFiles.ViewIdOf(file) is not null)
                {
                    ids.UnionWith(ContentFiles.Read<ViewContentFile>(file).Figures.SelectMany(f => f.Refs).Select(r => r.DatasetId));
                    continue;
                }

                switch (ContentFiles.NameOf(file))
                {
                    case ContentFiles.Dashboard:
                        var dashboard = ContentFiles.Read<DashboardContentFile>(file);
                        ids.UnionWith(dashboard.Kpis.Select(k => k.Ref.DatasetId).Concat(dashboard.Rankings.Select(r => r.Ref.DatasetId)));
                        break;
                    case ContentFiles.Correlations:
                        ids.UnionWith(ContentFiles.Read<CorrelationsContentFile>(file).Correlations
                            .SelectMany(e => new[] { e.X, e.Y, e.Z }).OfType<ContentAxis>().Select(a => a.Ref.DatasetId));
                        break;
                    case ContentFiles.Groups:
                        ids.UnionWith(ContentFiles.Read<GroupsContentFile>(file).Groups
                            .SelectMany(e => new[] { e.Indicator, e.ByIndicator }).OfType<ContentAxis>().Select(a => a.Ref.DatasetId));
                        break;
                    case ContentFiles.Gaps:
                        ids.UnionWith(ContentFiles.Read<GapsContentFile>(file).Gaps.Select(e => e.Indicator.DatasetId));
                        break;
                    case ContentFiles.Clusters:
                        ids.UnionWith(ContentFiles.Read<ClustersContentFile>(file).Clusters.Select(e => e.Indicator.DatasetId));
                        break;
                    case ContentFiles.Standouts:
                        ids.UnionWith(ContentFiles.Read<StandoutsContentFile>(file).Standouts.Select(e => e.Indicator.DatasetId));
                        break;
                    case ContentFiles.Distances:
                        ids.UnionWith(ContentFiles.Read<DistancesContentFile>(file).Distances.Select(e => e.Indicator.DatasetId));
                        break;
                    case ContentFiles.Relations:
                        ids.UnionWith(ContentFiles.Read<RelationsContentFile>(file).Relations
                            .SelectMany(e => (e.Others ?? []).Prepend(e.Indicator)).Select(i => i.DatasetId));
                        break;
                    default:
                        break;
                }
            }
            catch (InvalidDataException)
            {
                // Reported when the step runs.
            }
        }

        return ids;
    }

    [GeneratedRegex("^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$")]
    private static partial Regex CollationRegex();

    /// <summary>Keeps the entries without problems and reports each one left out, naming its file and position or id.</summary>
    private sealed class EntryCounter(IssueLog issues)
    {
        public int Read { get; private set; }

        public int Published { get; private set; }

        public Dictionary<string, IReadOnlyDictionary<string, string>> Words(
            string path, string what, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? words, ContentCatalog catalog)
        {
            var kept = new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
            foreach (var (level, text) in words ?? new Dictionary<string, IReadOnlyDictionary<string, string>>())
            {
                if (Pass(path, $"{what} '{level}'", ContentChecks.LevelWordProblems(what, level, text, catalog)))
                {
                    kept[level] = text;
                }
            }

            return kept;
        }

        public List<T> Keep<T>(string path, string what, IReadOnlyList<T>? entries, Func<T, int, string> name, Func<T, IEnumerable<string>> problems) =>
            [.. (entries ?? []).Where((entry, i) => Pass(path, $"{what} {name(entry, i)}", problems(entry)))];

        public List<T> KeepExamples<T>(
            IReadOnlyList<ContentFileText> files, string fileName, IReadOnlyList<T>? entries, Func<T, string> id, Func<T, IEnumerable<string>> problems,
            string what = "example")
        {
            var path = files.FirstOrDefault(f => ContentFiles.NameOf(f) == fileName)?.Path ?? fileName;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            return Keep(path, what, entries, (e, _) => $"'{id(e)}'", e =>
            {
                var own = new List<string>();
                if (!ContentChecks.IsId(id(e)))
                {
                    own.Add($"id '{id(e)}' must be lower-case words joined by '-'");
                }

                if (!seen.Add(id(e)))
                {
                    own.Add($"id '{id(e)}' is listed twice");
                }

                return own.Concat(problems(e));
            });
        }

        private bool Pass(string path, string entry, IEnumerable<string> problems)
        {
            Read++;
            var list = problems.ToList();
            if (list.Count == 0)
            {
                Published++;
                return true;
            }

            issues.Error(InvalidCode, $"Content file {path}: {entry} is left out: {string.Join("; ", list)}.");
            return false;
        }
    }
}
