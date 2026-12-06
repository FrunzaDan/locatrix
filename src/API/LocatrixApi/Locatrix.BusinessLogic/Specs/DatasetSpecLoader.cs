using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Localisation;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Specs;

/// <summary>One spec file as loaded: where it is, its country (from the folder), kind and dataset id.</summary>
public sealed record DatasetSpecFileInfo(string Path, string CountryCode, string Kind, string DatasetId);

/// <summary>Every dataset spec file, validated and turned into the generic builders' specs (ADR-0031).</summary>
public sealed class DatasetSpecs
{
    private static readonly Lazy<DatasetSpecs> LazyEmbedded = new(() =>
        DatasetSpecLoader.Load(DatasetSpecLoader.EmbeddedFiles(), TextTranslations.EmbeddedLanguages));

    internal DatasetSpecs(
        IReadOnlyList<DatasetSpecFileInfo> files, IReadOnlyList<TempoLocalitySpec> tempo, IReadOnlyList<EurostatDatasetSpec> eurostat,
        IReadOnlyList<RatioDatasetSpec> ratios, IReadOnlyList<InlineTranslation> translations, IReadOnlyList<OsmCountSpec> osmCounts,
        IReadOnlyList<PointCountSpec>? pointCounts = null)
    {
        PointCounts = pointCounts ?? [];
        Files = files;
        Tempo = tempo;
        Eurostat = eurostat;
        Ratios = ratios;
        Translations = translations;
        OsmCounts = osmCounts;
    }

    /// <summary>The spec files built into the pipeline (<c>Countries/&lt;CC&gt;/Specs/**/*.json</c>, embedded).</summary>
    public static DatasetSpecs Embedded => LazyEmbedded.Value;

    public IReadOnlyList<DatasetSpecFileInfo> Files { get; }

    public IReadOnlyList<TempoLocalitySpec> Tempo { get; }

    public IReadOnlyList<EurostatDatasetSpec> Eurostat { get; }

    public IReadOnlyList<RatioDatasetSpec> Ratios { get; }

    /// <summary>OpenStreetMap counts per UAT (ADR-0036).</summary>
    public IReadOnlyList<OsmCountSpec> OsmCounts { get; }

    /// <summary>Points of a published overlay counted per UAT and year (ADR-0045).</summary>
    public IReadOnlyList<PointCountSpec> PointCounts { get; }

    /// <summary>The specs' texts in the other languages, for the <c>catalog-texts</c> step (ADR-0029).</summary>
    public IReadOnlyList<InlineTranslation> Translations { get; }

    public TempoLocalitySpec TempoSpec(string datasetId) => Tempo.Single(s => s.DatasetId == datasetId);

    public EurostatDatasetSpec EurostatSpec(string datasetId) => Eurostat.Single(s => s.DatasetId == datasetId);

    public RatioDatasetSpec RatioSpec(string datasetId) => Ratios.Single(s => s.Id == datasetId);

    public OsmCountSpec OsmCountSpec(string datasetId) => OsmCounts.Single(s => s.DatasetId == datasetId);

    /// <summary>TEMPO matrices by [category,] county (wave 14 N).</summary>
    public IReadOnlyList<TempoCountySpec> TempoCounty { get; init; } = [];

    public TempoCountySpec TempoCountySpec(string datasetId) => TempoCounty.Single(s => s.DatasetId == datasetId);

    public PointCountSpec PointCountSpec(string datasetId) => PointCounts.Single(s => s.DatasetId == datasetId);

    /// <summary>The checks the spec files declare (ADR-0055), by dataset id; run by <see cref="SpecChecks"/> after each builder.</summary>
    public IReadOnlyDictionary<string, DatasetChecks> Checks { get; init; } = new Dictionary<string, DatasetChecks>(StringComparer.Ordinal);

    /// <summary>Static public-transport timetables counted per UAT (wave 17 G, ADR-0054).</summary>
    public IReadOnlyList<GtfsStaticSpec> GtfsStatic { get; init; } = [];
}

/// <summary>
/// Reads and checks the dataset spec files (ADR-0031). Each file is deserialised strictly into the record of its
/// <c>kind</c> (no unknown member, every required member present, no null where none is allowed), then checked: ids,
/// category, levels, codes, period rules, and a text in every catalog language. Any problem throws a
/// <see cref="InvalidDataException"/> whose message starts with "Dataset spec &lt;file&gt;:".
/// </summary>
public static partial class DatasetSpecLoader
{
    private const string ResourcePrefix = "Locatrix.BusinessLogic.";

    private static readonly JsonSerializerOptions Strict = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = false,
        UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        AllowDuplicateProperties = false,
        ReadCommentHandling = JsonCommentHandling.Disallow,
        AllowTrailingCommas = false,
    };

    private static readonly IReadOnlySet<string> KnownCategories = ConstantsOf(typeof(Categories));
    private static readonly IReadOnlySet<string> KnownSensitivities = ConstantsOf(typeof(IndicatorSensitivity));
    private static readonly IReadOnlySet<string> KnownMoneyBases = ConstantsOf(typeof(IndicatorMoneyBasis));
    private static readonly IReadOnlySet<string> KnownLevels = ConstantsOf(typeof(GeoLevels));
    private static readonly IReadOnlySet<string> KnownResolutions = ConstantsOf(typeof(TemporalResolution));
    private static readonly IReadOnlySet<string> KnownAggregations = ConstantsOf(typeof(Aggregation));
    private static readonly IReadOnlySet<string> KnownDirections = ConstantsOf(typeof(IndicatorDirection));
    private static readonly IReadOnlySet<string> KnownConcepts = ConstantsOf(typeof(IndicatorConcept));
    private static readonly IReadOnlySet<string> KnownKinds = ConstantsOf(typeof(IndicatorKind));

    /// <summary>The embedded spec files: (path from the project folder, e.g. "Countries/RO/Specs/housing/x.json", JSON).</summary>
    public static IReadOnlyList<(string Path, string Json)> EmbeddedFiles()
    {
        var assembly = typeof(DatasetSpecLoader).Assembly;
        return
        [
            .. assembly.GetManifestResourceNames()
                .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal) && n.EndsWith(".json", StringComparison.Ordinal))
                .Select(n => (Path: n[ResourcePrefix.Length..].Replace('\\', '/'), Name: n))
                // Only Countries/<CC>/Specs/**: a country's other content (checks.json, scenes.json) has its own loader.
                .Where(f => f.Path.StartsWith("Countries/", StringComparison.Ordinal) && f.Path.Contains("/Specs/", StringComparison.Ordinal))
                .OrderBy(f => f.Path, StringComparer.Ordinal)
                .Select(f => (f.Path, Read(assembly, f.Name))),
        ];
    }

    private static string Read(Assembly assembly, string name)
    {
        using var stream = assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException($"Embedded spec {name} is missing.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }

    /// <summary>
    /// Loads spec files given as (path, JSON); the path must be <c>Countries/&lt;CC&gt;/Specs/&lt;category&gt;/&lt;id&gt;.json</c>.
    /// <paramref name="languages"/> are the catalog's other languages: every translatable text needs each of them.
    /// </summary>
    public static DatasetSpecs Load(IEnumerable<(string Path, string Json)> files, IReadOnlyCollection<string> languages)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(languages);
        var infos = new List<DatasetSpecFileInfo>();
        var tempo = new List<TempoLocalitySpec>();
        var eurostat = new List<EurostatDatasetSpec>();
        var ratios = new List<RatioDatasetSpec>();
        var osmCounts = new List<OsmCountSpec>();
        var pointCounts = new List<PointCountSpec>();
        var translations = new List<InlineTranslation>();
        var tempoCounty = new List<TempoCountySpec>();
        var checks = new Dictionary<string, DatasetChecks>(StringComparer.Ordinal);
        var gtfsStatic = new List<GtfsStaticSpec>(); // wave 17 G
        var seenIds = new Dictionary<string, string>(StringComparer.Ordinal);
        var seenTexts = new Dictionary<(string Language, string English), (string Text, string File)>();

        foreach (var (path, json) in files)
        {
            var check = new Checker(path, languages);
            var (countryCode, category, fileId) = check.Location();
            var kind = check.KindOf(json);
            string id;
            string specCategory;
            switch (kind)
            {
                case DatasetSpecKinds.TempoLocality:
                    var t = check.Deserialize<TempoLocalitySpecFile>(json);
                    var tempoSpec = check.Tempo(t);
                    tempo.Add(tempoSpec);
                    check.Declared(t.Id, t.Checks, [.. tempoSpec.Indicators.Select(i => i.Definition)]);
                    (id, specCategory) = (t.Id, t.Category);
                    break;
                case DatasetSpecKinds.EurostatRegional:
                    var e = check.Deserialize<EurostatRegionalSpecFile>(json);
                    var eurostatSpec = check.Eurostat(e);
                    eurostat.Add(eurostatSpec);
                    check.Declared(e.Id, e.Checks, [.. eurostatSpec.Indicators.Select(i => i.Definition)]);
                    (id, specCategory) = (e.Id, e.Category);
                    break;
                case DatasetSpecKinds.OsmCount:
                    var o = check.Deserialize<OsmCountSpecFile>(json);
                    osmCounts.Add(check.OsmCount(o));
                    (id, specCategory) = (o.Id, o.Category);
                    break;
                case DatasetSpecKinds.TempoCounty:
                    var c = check.Deserialize<TempoCountySpecFile>(json);
                    var countySpec = check.TempoCounty(c);
                    tempoCounty.Add(countySpec);
                    check.Declared(c.Id, c.Checks, [.. countySpec.Indicators.Select(i => i.Definition)]);
                    (id, specCategory) = (c.Id, c.Category);
                    break;
                case DatasetSpecKinds.PointCount:
                    var p = check.Deserialize<PointCountSpecFile>(json);
                    pointCounts.Add(check.PointCount(p));
                    (id, specCategory) = (p.Id, p.Category);
                    break;
                // wave 17 G: its case below
                case DatasetSpecKinds.GtfsStatic:
                    var g = check.Deserialize<GtfsStaticSpecFile>(json);
                    gtfsStatic.Add(check.GtfsStatic(g));
                    (id, specCategory) = (g.Id, g.Category);
                    break;
                default:
                    var r = check.Deserialize<RatioSpecFile>(json);
                    var ratioSpec = check.Ratio(r);
                    ratios.Add(ratioSpec);
                    check.Declared(r.Id, r.Checks, [.. ratioSpec.Ratios.Select(i => i.Indicator)]);
                    (id, specCategory) = (r.Id, r.Category);
                    break;
            }

            check.That(id == fileId, $"id '{id}' must be the file name ('{fileId}').");
            check.That(id.StartsWith(countryCode.ToLowerInvariant() + "-", StringComparison.Ordinal),
                $"id '{id}' must start with the country code of its folder ('{countryCode.ToLowerInvariant()}-').");
            check.That(specCategory == category, $"category '{specCategory}' must be the name of its folder ('{category}').");
            if (seenIds.TryGetValue(id, out var other))
            {
                check.Fail($"dataset id '{id}' is also used by {other}.");
            }

            seenIds[id] = path;
            foreach (var translation in check.Translations)
            {
                if (seenTexts.TryGetValue((translation.Language, translation.English), out var earlier))
                {
                    check.That(earlier.Text == translation.Translation,
                        $"\"{Short(translation.English)}\" has another '{translation.Language}' text in {earlier.File} (\"{Short(earlier.Text)}\"); one English text has one translation.");
                    continue;
                }

                seenTexts[(translation.Language, translation.English)] = (translation.Translation, path);
                translations.Add(translation);
            }

            if (check.Checks is { } declared)
            {
                checks[id] = declared;
            }

            infos.Add(new DatasetSpecFileInfo(path, countryCode, kind, id));
        }

        return new DatasetSpecs(infos, tempo, eurostat, ratios, translations, osmCounts, pointCounts) { TempoCounty = tempoCounty, Checks = checks, GtfsStatic = gtfsStatic };
    }

    /// <summary>A spec file that cannot be used: the build stops before any download, naming the file and the problem.</summary>
    public static InvalidDataException Problem(string file, string problem) => new($"Dataset spec {file}: {problem}");

    private static string Short(string text) => text.Length <= 80 ? text : text[..80] + "…";

    private static HashSet<string> ConstantsOf(Type type) =>
    [
        .. type.GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (string)f.GetRawConstantValue()!),
    ];

    [GeneratedRegex("^Countries/(?<cc>[A-Z]{2})/Specs/(?<category>[a-z][a-z0-9-]*)/(?<id>[^/]+)\\.json$")]
    private static partial Regex PathRegex();

    [GeneratedRegex("^[a-z][a-z0-9]*(-[a-z0-9]+)*$")]
    private static partial Regex DatasetIdRegex();

    [GeneratedRegex("^[a-z][a-z0-9]*(_[a-z0-9]+)*$")]
    private static partial Regex CodeRegex();

    [GeneratedRegex("^[A-Z]{3}[0-9]{3,4}[A-Z]?$")]
    private static partial Regex TempoMatrixRegex();

    [GeneratedRegex("^[a-z0-9_]+$")]
    private static partial Regex EurostatCodeRegex();

    /// <summary>A TEMPO period word such as "Anul": a capital letter, then lower-case letters.</summary>
    [GeneratedRegex("^[A-Z][a-z]+$")]
    private static partial Regex YearOptionRegex();

    [GeneratedRegex("^[a-z]{2}$")]
    private static partial Regex LanguageRegex();

    /// <summary>A place id of the geography: a country code, then letters, digits or '_' (RO32, RO121, RO_179132).</summary>
    [GeneratedRegex("^[A-Z]{2}[A-Z0-9_]*$")]
    private static partial Regex PlaceIdRegex();

    [GeneratedRegex("^(18|19|20|21)[0-9]{2}$")]
    private static partial Regex SnapshotYearRegex();

    /// <summary>An OSM tag key or value as the spec files use them: lower case, digits and <c>_ : ; -</c>.</summary>
    [GeneratedRegex("^[a-z0-9][a-z0-9_:;-]*$")]
    private static partial Regex OsmTagRegex();

    /// <summary>The checks of one file; every failure names it.</summary>
    private sealed partial class Checker(string path, IReadOnlyCollection<string> languages)
    {
        public List<InlineTranslation> Translations { get; } = [];

        /// <summary>The file's declared checks (ADR-0055), once <see cref="Declared"/> has read them; null when it has none.</summary>
        public DatasetChecks? Checks { get; private set; }

        /// <summary>Checks and keeps the file's <c>checks</c> block against the indicators it defines.</summary>
        public void Declared(string id, SpecChecksFile? file, IReadOnlyList<IndicatorDefinition> indicators)
        {
            Checks = file is null ? null : SpecChecks.Resolve(id, file, indicators, Fail);
        }

        public void Fail(string problem) => throw Problem(path, problem);

        public void That(bool condition, string problem)
        {
            if (!condition)
            {
                Fail(problem);
            }
        }

        public (string CountryCode, string Category, string Id) Location()
        {
            var match = PathRegex().Match(path);
            That(match.Success, "a spec file must be at Countries/<CC>/Specs/<category>/<dataset-id>.json.");
            return (match.Groups["cc"].Value, match.Groups["category"].Value, match.Groups["id"].Value);
        }

        public string KindOf(string json)
        {
            try
            {
                using var document = JsonDocument.Parse(json);
                That(document.RootElement.ValueKind == JsonValueKind.Object, "the file must hold one JSON object.");
                That(document.RootElement.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String,
                    $"'kind' is missing; it names the builder: {string.Join(", ", DatasetSpecKinds.All)}.");
                var name = kind.GetString()!;
                That(DatasetSpecKinds.All.Contains(name), $"unknown kind '{name}'; known kinds: {string.Join(", ", DatasetSpecKinds.All)}.");
                return name;
            }
            catch (JsonException ex)
            {
                Fail($"not valid JSON ({ex.Message})");
                throw;
            }
        }

        public T Deserialize<T>(string json)
        {
            try
            {
                return JsonSerializer.Deserialize<T>(json, Strict) ?? throw Problem(path, "the file is empty.");
            }
            catch (JsonException ex)
            {
                Fail(ex.Message);
                throw;
            }
        }

        public TempoLocalitySpec Tempo(TempoLocalitySpecFile spec)
        {
            Common(spec.Id, spec.Category, spec.Tags);
            That(spec.Indicators.Count > 0, "'indicators' is empty.");
            Unique(spec.Indicators.Select(i => i.Id), "indicator id");
            foreach (var matrix in spec.Indicators.GroupBy(i => i.Matrix, StringComparer.Ordinal))
            {
                That(TempoMatrixRegex().IsMatch(matrix.Key), $"'{matrix.Key}' is not a TEMPO matrix code (such as LOC104B).");
                var withOption = matrix.Count(i => i.Option is not null);
                That(withOption == 0 ? matrix.Count() == 1 : withOption == matrix.Count(),
                    $"matrix {matrix.Key}: either every indicator names its 'option' (the category), or the matrix has no category and holds one indicator.");
                Unique(matrix.Where(i => i.Option is not null).Select(i => i.Option!), $"option of matrix {matrix.Key}");
            }

            That(spec.FirstYear is null or >= 1900 and <= 2100, $"'firstYear' {spec.FirstYear} is not a plausible year.");
            That(spec.SumOver is null || (spec.SumOver.Count > 0 && spec.SumOver.All(s => !string.IsNullOrWhiteSpace(s))), "'sumOver' needs dimension labels.");
            That(spec.YearOption is null || YearOptionRegex().IsMatch(spec.YearOption), $"'yearOption' '{spec.YearOption}' must be one word that starts the yearly options' labels (such as \"Anul\").");
            That(spec.SeriesBreaks is null || spec.SeriesBreaks.Count > 0, "'seriesBreaks' is empty.");
            Unique((spec.SeriesBreaks ?? []).Select(b => b.Year.ToString(System.Globalization.CultureInfo.InvariantCulture)), "'seriesBreaks' year");
            var breakLabels = new Dictionary<string, LocalisedText>(StringComparer.Ordinal);
            foreach (var seriesBreak in spec.SeriesBreaks ?? [])
            {
                That(seriesBreak.Year > (spec.FirstYear ?? TempoLocalityBuilder.FromYear) && seriesBreak.Year <= 2100,
                    $"'seriesBreaks' year {seriesBreak.Year} must fall after the first year published.");
                That(CodeRegex().IsMatch(seriesBreak.Code), $"'seriesBreaks' code '{seriesBreak.Code}' must be lower_snake_case.");
                That(!breakLabels.TryGetValue(seriesBreak.Code, out var label) || label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal).SequenceEqual(seriesBreak.Label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal)),
                    $"'seriesBreaks' code '{seriesBreak.Code}' has two labels; one flag code has one label.");
                breakLabels[seriesBreak.Code] = seriesBreak.Label;
            }

            return new TempoLocalitySpec(
                spec.Id, Text(spec.Title, "title"), Text(spec.Description, "description"), spec.Category, spec.Tags,
                [
                    .. spec.Indicators.Select(i => new TempoIndicator(i.Matrix, i.Option,
                        Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with { Kind = IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario, Sensitivity = SensitivityOf(i.Id, i.Sensitivity, i.Direction), MoneyBasis = MoneyBasisOf(i.Id, i.MoneyBasis), Concept = ConceptOf(i.Id, i.Concept), Reference = ReferenceOf(i.Id, i.Reference) })),
                ],
                [.. spec.Notes.Select((n, index) => Text(n, $"notes[{index}]"))],
                spec.SumOver,
                spec.FirstYear,
                spec.SeriesBreaks?.Select(b => new TempoSeriesBreak(b.Year, b.Code, Text(b.Label, $"seriesBreaks {b.Year} label"))).ToList(),
                spec.YearOption);
        }

        public EurostatDatasetSpec Eurostat(EurostatRegionalSpecFile spec)
        {
            Common(spec.Id, spec.Category, spec.Tags);
            That(EurostatCodeRegex().IsMatch(spec.EurostatCode), $"'{spec.EurostatCode}' is not a Eurostat dataset code (such as demo_r_pjanaggr3).");
            That(spec.SinceYear is >= 1900 and <= 2100, $"'sinceYear' {spec.SinceYear} is not a plausible year.");
            That(spec.GeoLevels.Count > 0, "'geoLevels' is empty.");
            foreach (var level in spec.GeoLevels)
            {
                That(KnownLevels.Contains(level), $"unknown geography level '{level}'; known: {string.Join(", ", KnownLevels.Order(StringComparer.Ordinal))}.");
            }

            That(!string.IsNullOrWhiteSpace(spec.IndicatorDimension) && spec.IndicatorDimension is not ("geo" or "time"),
                "'indicatorDimension' must name the dimension that holds the indicators (not geo or time).");
            foreach (var (dimension, code) in spec.Filters)
            {
                That(dimension is not ("geo" or "time") && dimension != spec.IndicatorDimension && !string.IsNullOrWhiteSpace(code),
                    $"filter '{dimension}' must fix another dimension than geo, time and the indicators' to a code.");
            }

            That(spec.Indicators.Count > 0, "'indicators' is empty.");
            Unique(spec.Indicators.Select(i => i.Id), "indicator id");
            That(spec.Indicators.All(i => !string.IsNullOrWhiteSpace(i.Code)), "an indicator has no 'code'.");
            // Further breakdowns (ADR-0035): every indicator fixes the same other dimensions, so each cell has one indicator.
            var breakdowns = spec.Indicators[0].Filters?.Keys.Order(StringComparer.Ordinal).ToList() ?? [];
            foreach (var i in spec.Indicators)
            {
                var own = i.Filters ?? new Dictionary<string, string>();
                That(own.Keys.Order(StringComparer.Ordinal).SequenceEqual(breakdowns, StringComparer.Ordinal),
                    $"indicator {i.Id}: 'filters' must name the same dimensions as the first indicator's ({(breakdowns.Count == 0 ? "none" : string.Join(", ", breakdowns))}).");
                foreach (var (dimension, code) in own)
                {
                    That(dimension is not ("geo" or "time") && dimension != spec.IndicatorDimension && !spec.Filters.ContainsKey(dimension)
                         && !string.IsNullOrWhiteSpace(code),
                        $"indicator {i.Id}: filter '{dimension}' must fix a dimension other than geo, time, the indicators' and the file's filters to a code.");
                }
            }

            Unique(spec.Indicators.Select(i => EurostatIndicator.KeyOf(i.Code, i.Filters)), "indicator code and filters");
            var breakLabels = new Dictionary<string, LocalisedText>(StringComparer.Ordinal);
            foreach (var i in spec.Indicators)
            {
                That(i.SeriesBreaks is null || i.SeriesBreaks.Count > 0, $"indicator {i.Id}: 'seriesBreaks' is empty.");
                Unique((i.SeriesBreaks ?? []).Select(b => b.Year.ToString(System.Globalization.CultureInfo.InvariantCulture)), $"indicator {i.Id}: 'seriesBreaks' year");
                foreach (var seriesBreak in i.SeriesBreaks ?? [])
                {
                    That(seriesBreak.Year > spec.SinceYear && seriesBreak.Year <= 2100, $"indicator {i.Id}: 'seriesBreaks' year {seriesBreak.Year} must fall after 'sinceYear'.");
                    That(CodeRegex().IsMatch(seriesBreak.Code), $"'seriesBreaks' code '{seriesBreak.Code}' must be lower_snake_case.");
                    That(!breakLabels.TryGetValue(seriesBreak.Code, out var label) || label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal).SequenceEqual(seriesBreak.Label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal)),
                        $"'seriesBreaks' code '{seriesBreak.Code}' has two labels; one flag code has one label.");
                    breakLabels[seriesBreak.Code] = seriesBreak.Label;
                }
            }

            var indicators = spec.Indicators
                .Select(i => new EurostatIndicator(i.Code, i.Filters ?? new Dictionary<string, string>(),
                    Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with { Kind = IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario, Sensitivity = SensitivityOf(i.Id, i.Sensitivity, i.Direction), MoneyBasis = MoneyBasisOf(i.Id, i.MoneyBasis), Concept = ConceptOf(i.Id, i.Concept), Reference = ReferenceOf(i.Id, i.Reference) },
                    i.AllowNegative,
                    i.SeriesBreaks?.Select(b => new TempoSeriesBreak(b.Year, b.Code, Text(b.Label, $"indicator {i.Id} seriesBreaks {b.Year} label"))).ToList()))
                .ToList();

            return new EurostatDatasetSpec(
                spec.Id, spec.EurostatCode, Text(spec.Title, "title"), Text(spec.Description, "description"), spec.Category, spec.Tags,
                new Dictionary<string, string>(spec.Filters, StringComparer.Ordinal), spec.IndicatorDimension, indicators, spec.SinceYear,
                spec.GeoLevels,
                spec.Notes?.Select((n, index) => Text(n, $"notes[{index}]")).ToList());
        }

        public RatioDatasetSpec Ratio(RatioSpecFile spec)
        {
            Common(spec.Id, spec.Category, spec.Tags);
            That(KnownResolutions.Contains(spec.TemporalResolution),
                $"unknown temporalResolution '{spec.TemporalResolution}'; known: {string.Join(", ", KnownResolutions.Order(StringComparer.Ordinal))}.");
            That(spec.Ratios.Count > 0, "'ratios' is empty.");
            Unique(spec.Ratios.Select(r => r.Id), "ratio id");
            var ratios = new List<RatioDefinition>();
            foreach (var r in spec.Ratios)
            {
                That(double.IsFinite(r.Scale) && r.Scale > 0, $"ratio {r.Id}: 'scale' must be a positive number.");
                That(RatioPeriods.ByName.ContainsKey(r.Period),
                    $"ratio {r.Id}: unknown period rule '{r.Period}'; known: {string.Join(", ", RatioPeriods.ByName.Keys)}.");
                That(r.FromYear is null or >= 1900 and <= 2100, $"ratio {r.Id}: 'fromYear' {r.FromYear} is not a plausible year.");
                That(r.ToYear is null or >= 1900 and <= 2100, $"ratio {r.Id}: 'toYear' {r.ToYear} is not a plausible year.");
                That(r.FromYear is null || r.ToYear is null || r.FromYear <= r.ToYear, $"ratio {r.Id}: 'fromYear' {r.FromYear} is after 'toYear' {r.ToYear}.");
                var numerator = Operand(r.Id, "numerator", r.Numerator);
                var denominator = Operand(r.Id, "denominator", r.Denominator);
                That(numerator.Terms.Concat(denominator.Terms).All(t => t.Sign > 0) || r.Formula.En.Contains('−', StringComparison.Ordinal),
                    $"ratio {r.Id}: the formula must show every term, with '−' for the subtracted ones.");
                That(r.ExcludePlaces is null || (r.ExcludePlaces.Count > 0 && r.ExcludePlaces.All(p => !string.IsNullOrWhiteSpace(p))),
                    $"ratio {r.Id}: 'excludePlaces' needs geo ids.");
                That(r.CarriedFlags is null || (r.CarriedFlags.Count > 0 && r.CarriedFlags.All(f => !string.IsNullOrWhiteSpace(f))),
                    $"ratio {r.Id}: 'carriedFlags' needs flag codes.");
                var exclude = r.ExcludePlaces?.ToHashSet(StringComparer.Ordinal);
                ratios.Add(new RatioDefinition(
                    Indicator(r.Id, r.Name, r.Description, r.Unit, Aggregation.None, r.Decimals, r.Formula, r.Direction) with { Kind = IndicatorKindOf(r.Id, r.Kind, r.Scenario), Scenario = r.Scenario, Sensitivity = SensitivityOf(r.Id, r.Sensitivity, r.Direction), MoneyBasis = MoneyBasisOf(r.Id, r.MoneyBasis), Concept = ConceptOf(r.Id, r.Concept), Reference = ReferenceOf(r.Id, r.Reference) },
                    numerator,
                    denominator,
                    r.Scale,
                    RatioPeriods.Resolve(r.Period, r.FromYear, r.ToYear),
                    Text(r.PeriodRule, $"ratio {r.Id} periodRule"),
                    exclude is null ? null : geo => !exclude.Contains(geo),
                    r.CarriedFlags,
                    r.SnapshotDenominator,
                    r.AllowNegative,
                    r.DenominatorPlacesOnly));
            }

            That(spec.Notes is null || spec.Notes.Count > 0, "'notes' is empty.");
            return new RatioDatasetSpec(
                spec.Id, Text(spec.Title, "title"), Text(spec.Description, "description"), spec.Category, spec.Tags,
                spec.TemporalResolution, Text(spec.UpdateFrequency, "updateFrequency"), ratios,
                spec.Notes?.Select((n, index) => Text(n, $"notes[{index}]")).ToList());
        }

        public OsmCountSpec OsmCount(OsmCountSpecFile spec)
        {
            Common(spec.Id, spec.Category, spec.Tags);
            That(spec.Indicators.Count > 0, "'indicators' is empty.");
            Unique(spec.Indicators.Select(i => i.Id), "indicator id");
            var notes = spec.Notes.Select((n, index) => Text(n, $"notes[{index}]")).ToList();
            var indicators = new List<OsmCountIndicator>();
            foreach (var i in spec.Indicators)
            {
                That(!string.IsNullOrWhiteSpace(i.Counted.One) && !string.IsNullOrWhiteSpace(i.Counted.Other),
                    $"indicator {i.Id}: 'counted' needs the English words for one and several elements.");
                That(i.Match.Count > 0, $"indicator {i.Id}: 'match' needs at least one condition.");
                That(i.Except is null || i.Except.Count > 0, $"indicator {i.Id}: 'except' needs at least one condition.");
                foreach (var condition in i.Match.Concat(i.Except ?? []))
                {
                    That(condition.Count > 0, $"indicator {i.Id}: a condition names no tag.");
                    foreach (var (key, values) in condition)
                    {
                        That(OsmTagRegex().IsMatch(key), $"indicator {i.Id}: '{key}' is not an OSM tag key.");
                        That(values.Count > 0 && values.All(v => OsmTagRegex().IsMatch(v)), $"indicator {i.Id}: tag '{key}' needs OSM values.");
                        Unique(values, $"value of tag '{key}' in indicator {i.Id}");
                    }
                }

                var definition = Indicator(i.Id, i.Name, i.Description, i.Unit, Aggregation.Sum, 0, null, null) with { Kind = IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario };
                var filter = new OsmTagFilter(i.Match, i.Except);
                foreach (var pair in filter.Pairs)
                {
                    That(definition.Description.Contains(pair, StringComparison.Ordinal) || notes.Any(n => n.Contains(pair, StringComparison.Ordinal)),
                        $"indicator {i.Id}: the tag {pair} must be named in its description or in the notes.");
                }

                indicators.Add(new OsmCountIndicator(definition with { DerivedLevels = OsmCountBuilder.DerivedLevels }, i.Counted.One, i.Counted.Other, filter));
            }

            return new OsmCountSpec(
                spec.Id, Text(spec.Title, "title"), Text(spec.Description, "description"), spec.Category, spec.Tags, indicators, notes, spec.MergeNested);
        }

        /// <summary>
        /// A <c>tempo-county</c> file: indicators as in <c>tempo-locality</c> (one matrix holds options or one indicator),
        /// optional first year and series breaks, and labels that name no county with the place each stands for.
        /// </summary>
        public TempoCountySpec TempoCounty(TempoCountySpecFile spec)
        {
            Common(spec.Id, spec.Category, spec.Tags);
            That(spec.Indicators.Count > 0, "'indicators' is empty.");
            Unique(spec.Indicators.Select(i => i.Id), "indicator id");
            foreach (var matrix in spec.Indicators.GroupBy(i => i.Matrix, StringComparer.Ordinal))
            {
                That(TempoMatrixRegex().IsMatch(matrix.Key), $"'{matrix.Key}' is not a TEMPO matrix code (such as TRN104F).");
                var withOption = matrix.Count(i => i.Option is not null);
                That(withOption == 0 ? matrix.Count() == 1 : withOption == matrix.Count(),
                    $"matrix {matrix.Key}: either every indicator names its 'option' (the category), or the matrix has no category and holds one indicator.");
                Unique(matrix.Where(i => i.Option is not null).Select(i => i.Option!), $"option of matrix {matrix.Key}");
            }

            That(spec.FirstYear is null or >= 1900 and <= 2100, $"'firstYear' {spec.FirstYear} is not a plausible year.");
            That(spec.SeriesBreaks is null || spec.SeriesBreaks.Count > 0, "'seriesBreaks' is empty.");
            Unique((spec.SeriesBreaks ?? []).Select(b => b.Year.ToString(System.Globalization.CultureInfo.InvariantCulture)), "'seriesBreaks' year");
            var breakLabels = new Dictionary<string, LocalisedText>(StringComparer.Ordinal);
            foreach (var seriesBreak in spec.SeriesBreaks ?? [])
            {
                That(seriesBreak.Year > (spec.FirstYear ?? 1900) && seriesBreak.Year <= 2100,
                    $"'seriesBreaks' year {seriesBreak.Year} must fall after the first year published.");
                That(CodeRegex().IsMatch(seriesBreak.Code), $"'seriesBreaks' code '{seriesBreak.Code}' must be lower_snake_case.");
                That(!breakLabels.TryGetValue(seriesBreak.Code, out var label) || label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal).SequenceEqual(seriesBreak.Label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal)),
                    $"'seriesBreaks' code '{seriesBreak.Code}' has two labels; one flag code has one label.");
                breakLabels[seriesBreak.Code] = seriesBreak.Label;
            }

            That(spec.Places is null || spec.Places.Count > 0, "'places' is empty.");
            Unique((spec.Places ?? []).Select(p => NameNormalizer.Key(p.Label)), "'places' label");
            var country = Location().CountryCode;
            foreach (var place in spec.Places ?? [])
            {
                That(!string.IsNullOrWhiteSpace(place.Label), "a 'places' entry has no 'label'.");
                That(PlaceIdRegex().IsMatch(place.GeoId) && place.GeoId.StartsWith(country, StringComparison.Ordinal),
                    $"'places' geoId '{place.GeoId}' must be a place id of the folder's country (such as {country}32).");
            }

            return new TempoCountySpec(
                spec.Id, Text(spec.Title, "title"), Text(spec.Description, "description"), spec.Category, spec.Tags,
                [
                    .. spec.Indicators.Select(i => new TempoIndicator(i.Matrix, i.Option,
                        Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with { Kind = IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario, Sensitivity = SensitivityOf(i.Id, i.Sensitivity, i.Direction), MoneyBasis = MoneyBasisOf(i.Id, i.MoneyBasis), Concept = ConceptOf(i.Id, i.Concept), Reference = ReferenceOf(i.Id, i.Reference) })),
                ],
                [.. spec.Notes.Select((n, index) => Text(n, $"notes[{index}]"))],
                spec.FirstYear,
                spec.SeriesBreaks?.Select(b => new TempoSeriesBreak(b.Year, b.Code, Text(b.Label, $"seriesBreaks {b.Year} label"))).ToList(),
                spec.Places?.Select(p => new TempoPlaceLabel(p.Label.Trim(), p.GeoId, Text(p.Note, $"places '{p.Label}' note"))).ToList());
        }

        /// <summary>
        /// A <c>point-count</c> file (ADR-0045): an overlay id, a zero rule (a label for <c>coverage-gap</c> only), a date
        /// property or a snapshot period (one, not both), plausible years, filters with exactly one test each, named in the
        /// indicator's description or the notes. The overlay's properties are checked against its builder at start-up
        /// (<see cref="Derived.PointCountBuilder.Check"/>).
        /// </summary>
        public PointCountSpec PointCount(PointCountSpecFile spec)
        {
            Common(spec.Id, spec.Category, spec.Tags);
            That(DatasetIdRegex().IsMatch(spec.Overlay), $"'overlay' '{spec.Overlay}' is not an overlay id.");
            That(PointCountZero.All.Contains(spec.Zero), $"unknown zero rule '{spec.Zero}'; known: {string.Join(", ", PointCountZero.All)}.");
            That((spec.Zero == PointCountZero.CoverageGap) == (spec.ZeroLabel is not null),
                "'zeroLabel' (the flag's label) is required with zero 'coverage-gap' and refused with 'none-recorded'.");
            That((spec.DateProperty is null) != (spec.SnapshotPeriod is null),
                "give either 'dateProperty' (counts per year) or 'snapshotPeriod' (one period), not both or neither.");
            That(spec.DateProperty is null || !string.IsNullOrWhiteSpace(spec.DateProperty), "'dateProperty' is empty.");
            That(spec.SnapshotPeriod is null || SnapshotYearRegex().IsMatch(spec.SnapshotPeriod),
                $"'snapshotPeriod' '{spec.SnapshotPeriod}' is not a year (such as 2024).");
            Years(spec.FromYear, spec.ToYear, "");
            That(spec.DateProperty is not null || (spec.FromYear is null && spec.ToYear is null), "'fromYear' and 'toYear' need a 'dateProperty'.");
            That(spec.Indicators.Count > 0, "'indicators' is empty.");
            Unique(spec.Indicators.Select(i => i.Id), "indicator id");
            var notes = spec.Notes.Select((n, index) => Text(n, $"notes[{index}]")).ToList();
            var zeroLabel = spec.ZeroLabel is null ? null : Text(spec.ZeroLabel, "zeroLabel");
            var indicators = new List<PointCountIndicator>();
            foreach (var i in spec.Indicators)
            {
                That(!string.IsNullOrWhiteSpace(i.Counted.One) && !string.IsNullOrWhiteSpace(i.Counted.Other),
                    $"indicator {i.Id}: 'counted' needs the English words for one and several features.");
                Years(i.FromYear, i.ToYear, $"indicator {i.Id}: ");
                That(spec.DateProperty is not null || (i.FromYear is null && i.ToYear is null), $"indicator {i.Id}: 'fromYear' and 'toYear' need a 'dateProperty'.");
                That(i.Filters is null || i.Filters.Count > 0, $"indicator {i.Id}: 'filters' is empty; leave it out to count every feature.");
                var filters = new List<PointCountFilter>();
                foreach (var f in i.Filters ?? [])
                {
                    That(!string.IsNullOrWhiteSpace(f.Property), $"indicator {i.Id}: a filter names no 'property'.");
                    var tests = (f.EqualTo is null ? 0 : 1) + (f.OneOf is null ? 0 : 1) + (f.AtLeast is null ? 0 : 1) + (f.AtMost is null ? 0 : 1);
                    That(tests == 1, $"indicator {i.Id}: the filter on '{f.Property}' needs exactly one of 'equals', 'in', 'atLeast', 'atMost'.");
                    That(f.OneOf is null || (f.OneOf.Count > 0 && f.OneOf.All(v => v.Length > 0)), $"indicator {i.Id}: 'in' on '{f.Property}' needs values.");
                    That(f.AtLeast is null || double.IsFinite(f.AtLeast.Value), $"indicator {i.Id}: 'atLeast' must be a number.");
                    That(f.AtMost is null || double.IsFinite(f.AtMost.Value), $"indicator {i.Id}: 'atMost' must be a number.");
                    Unique(f.OneOf ?? [], $"value of 'in' on '{f.Property}' in indicator {i.Id}");
                    filters.Add(new PointCountFilter(f.Property, f.EqualTo, f.OneOf, f.AtLeast, f.AtMost));
                }

                var definition = Indicator(i.Id, i.Name, i.Description, i.Unit, Aggregation.Sum, 0, null, null) with
                {
                    Kind = IndicatorKindOf(i.Id, i.Kind, i.Scenario),
                    Scenario = i.Scenario,
                    DerivedLevels = PointCountBuilder.DerivedLevels,
                };
                foreach (var value in filters.SelectMany(f => f.Values))
                {
                    That(definition.Description.Contains(value, StringComparison.Ordinal) || notes.Any(n => n.Contains(value, StringComparison.Ordinal)),
                        $"indicator {i.Id}: the filter value '{value}' must be named in its description or in the notes.");
                }

                indicators.Add(new PointCountIndicator(definition, i.Counted.One, i.Counted.Other, filters, i.FromYear, i.ToYear));
            }

            return new PointCountSpec(
                spec.Id, Text(spec.Title, "title"), Text(spec.Description, "description"), spec.Category, spec.Tags, spec.Overlay,
                spec.DateProperty, spec.SnapshotPeriod, spec.Zero, zeroLabel, spec.FromYear, spec.ToYear, indicators, notes, path);
        }

        private void Years(int? from, int? to, string where)
        {
            That(from is null or >= 1800 and <= 2100, $"{where}'fromYear' {from} is not a plausible year.");
            That(to is null or >= 1800 and <= 2100, $"{where}'toYear' {to} is not a plausible year.");
            That(from is null || to is null || from <= to, $"{where}'fromYear' {from} is after 'toYear' {to}.");
        }

        /// <summary>A numerator or denominator: one input, or a signed sum of 2–4 inputs (ADR-0012 wave 13 amendment).</summary>
        private RatioOperand Operand(string ratio, string role, RatioInputSpecFile operand)
        {
            if (operand.Sum is not { } sum)
            {
                return new RatioOperand(Input(ratio, role, operand));
            }

            That(operand.Dataset is null && operand.Indicator is null && operand.Plus is null,
                $"ratio {ratio}: {role} has a 'sum' and a 'dataset', 'indicator' or 'plus'; give one input or a sum of inputs, not both.");
            That(sum.Count is >= 2 and <= RatioOperand.MaxTerms, $"ratio {ratio}: {role} 'sum' needs 2–{RatioOperand.MaxTerms} terms; it has {sum.Count}.");
            var terms = new List<RatioTerm>();
            for (var i = 0; i < sum.Count; i++)
            {
                var where = $"{role} term {i + 1}";
                That(sum[i].Input.Sum is null, $"ratio {ratio}: {where} is a sum; a term is one input.");
                That(sum[i].Sign is 1 or -1, $"ratio {ratio}: {where} has sign {sum[i].Sign}; a sign is 1 or -1.");
                terms.Add(new RatioTerm(Input(ratio, where, sum[i].Input), sum[i].Sign));
            }

            Unique(terms.SelectMany(t => t.Input.Parts.Select(p => $"{t.Input.DatasetId}/{p}")), $"{role} term of ratio {ratio}");
            return new RatioOperand(terms);
        }

        private InputIndicator Input(string ratio, string role, RatioInputSpecFile input)
        {
            That(input.Dataset is not null && input.Indicator is not null, $"ratio {ratio}: {role} needs a 'dataset' and an 'indicator' (or a 'sum' of inputs).");
            That(DatasetIdRegex().IsMatch(input.Dataset!), $"ratio {ratio}: {role} dataset '{input.Dataset}' is not a dataset id.");
            That(CodeRegex().IsMatch(input.Indicator!), $"ratio {ratio}: {role} indicator '{input.Indicator}' must be lower_snake_case.");
            if (input.Plus is { } plus)
            {
                That(plus.Count > 0 && plus.All(p => CodeRegex().IsMatch(p)), $"ratio {ratio}: {role} 'plus' needs lower_snake_case indicator ids.");
                Unique([input.Indicator!, .. plus], $"{role} part of ratio {ratio}");
            }

            return new InputIndicator(input.Dataset!, input.Indicator!, input.Plus);
        }

        private void Common(string id, string category, IReadOnlyList<string> tags)
        {
            That(DatasetIdRegex().IsMatch(id), $"id '{id}' must be lower-case words joined by '-'.");
            That(KnownCategories.Contains(category),
                $"unknown category '{category}'; known: {string.Join(", ", KnownCategories.Order(StringComparer.Ordinal))}.");
            That(tags.Count > 0 && tags.All(t => !string.IsNullOrWhiteSpace(t)), "'tags' needs at least one tag.");
            Unique(tags, "tag");
        }

        private IndicatorDefinition Indicator(
            string id, LocalisedText name, LocalisedText description, LocalisedText unit, string aggregation, int decimals, LocalisedText? formula, string? direction)
        {
            That(CodeRegex().IsMatch(id), $"indicator id '{id}' must be lower_snake_case.");
            That(KnownAggregations.Contains(aggregation), $"indicator {id}: unknown aggregation '{aggregation}'; known: {string.Join(", ", KnownAggregations)}.");
            That(decimals is >= 0 and <= 6, $"indicator {id}: 'decimals' must be 0–6.");
            That(direction is null || KnownDirections.Contains(direction),
                $"indicator {id}: unknown direction '{direction}'; known: {string.Join(", ", KnownDirections)} (or none).");
            return new IndicatorDefinition(
                id, Text(name, $"indicator {id} name"), Text(description, $"indicator {id} description"), Text(unit, $"indicator {id} unit"),
                aggregation, decimals, [], formula is null ? null : Text(formula, $"indicator {id} formula"), direction);
        }

        /// <summary>
        /// An indicator's kind as published (ADR-0041): null for observed (the default, also when the file says
        /// "observed"), <see cref="IndicatorKind.Modelled"/> for a projection, which must name its scenario; a scenario on
        /// an observed indicator is refused.
        /// </summary>
        private string? IndicatorKindOf(string id, string? kind, string? scenario)
        {
            That(kind is null || KnownKinds.Contains(kind),
                $"indicator {id}: unknown kind '{kind}'; known: {string.Join(", ", KnownKinds.Order(StringComparer.Ordinal))} (absent: observed).");
            var modelled = kind == IndicatorKind.Modelled;
            That(!modelled || !string.IsNullOrWhiteSpace(scenario), $"indicator {id}: a modelled indicator needs its 'scenario' (such as \"RCP4.5\").");
            That(modelled || scenario is null, $"indicator {id}: 'scenario' is only for a modelled indicator (kind \"modelled\").");
            return modelled ? IndicatorKind.Modelled : null;
        }

        /// <summary>
        /// An indicator's sensitivity (ADR-0048): one of <see cref="IndicatorSensitivity"/> or none; a sensitive
        /// indicator has no better side, so a direction with it is refused.
        /// </summary>
        private string? SensitivityOf(string id, string? sensitivity, string? direction)
        {
            That(sensitivity is null || KnownSensitivities.Contains(sensitivity),
                $"indicator {id}: unknown sensitivity '{sensitivity}'; known: {string.Join(", ", KnownSensitivities.Order(StringComparer.Ordinal))} (or none).");
            That(sensitivity is null || direction is null, $"indicator {id}: a sensitive indicator has no 'direction' (ADR-0048).");
            return sensitivity;
        }

        /// <summary>What a money indicator's lei are (ADR-0046): one of <see cref="IndicatorMoneyBasis"/> or none.</summary>
        private string? MoneyBasisOf(string id, string? basis)
        {
            That(basis is null || KnownMoneyBases.Contains(basis),
                $"indicator {id}: unknown moneyBasis '{basis}'; known: {string.Join(", ", KnownMoneyBases.Order(StringComparer.Ordinal))} (or none).");
            return basis;
        }

        /// <summary>What an indicator is (ADR-0057): one of <see cref="IndicatorConcept"/> or none.</summary>
        private string? ConceptOf(string id, string? concept)
        {
            That(concept is null || KnownConcepts.Contains(concept),
                $"indicator {id}: unknown concept '{concept}'; known: {string.Join(", ", KnownConcepts.Order(StringComparer.Ordinal))} (or none).");
            return concept;
        }

        /// <summary>
        /// A cited target or limit (ADR-0057), its texts collected for translation. Its rules (a direction, aggregation
        /// none, an https URL) are checked by the publisher, so builders and spec files share them.
        /// </summary>
        private CitedReference? ReferenceOf(string id, CitedReferenceSpecFile? reference) =>
            reference is null
                ? null
                : new CitedReference(
                    reference.Value, Text(reference.Label, $"indicator {id} reference label"),
                    Text(reference.Citation, $"indicator {id} reference citation"), reference.Url, reference.InForceFrom);

        /// <summary>The English of a text, after checking its languages; the translations are collected for the catalog.</summary>
        private string Text(LocalisedText text, string where)
        {
            var english = text.En;
            That(!string.IsNullOrWhiteSpace(english), $"{where} has no English ('en') text.");
            foreach (var (language, value) in text.ByLanguage)
            {
                That(LanguageRegex().IsMatch(language) && (language == LocalisedText.English || languages.Contains(language)),
                    $"{where}: '{language}' is not a catalog language ({string.Join(", ", [LocalisedText.English, .. languages])}).");
                That(!string.IsNullOrWhiteSpace(value), $"{where}: the '{language}' text is empty.");
            }

            if (CatalogLocaliser.IsTranslatable(english) && !CatalogLocaliser.AppFormattedUnits.Contains(english))
            {
                foreach (var language in languages)
                {
                    That(text.ByLanguage.ContainsKey(language), $"{where} needs its '{language}' text next to the English (\"{Short(english)}\").");
                    Translations.Add(new InlineTranslation(language, english, text.ByLanguage[language], $"{path} ({where})"));
                }
            }

            return english;
        }

        private void Unique(IEnumerable<string> values, string what)
        {
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var value in values)
            {
                That(seen.Add(value), $"{what} '{value}' is listed twice.");
            }
        }
    }
}
