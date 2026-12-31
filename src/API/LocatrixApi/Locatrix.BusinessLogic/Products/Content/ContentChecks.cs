using System.Globalization;
using System.Reflection;
using System.Text.RegularExpressions;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;

namespace Locatrix.BusinessLogic.Products.Content;

/// <summary>
/// What a country's content is checked against: its level ids, the datasets this build publishes, the catalog's
/// languages (English and the others; every text needs each), the ids of its map layers and live layers, and the level of
/// each of its places (null: not read, since no entry names a place).
/// </summary>
public sealed record ContentCatalog(
    string CountryCode, IReadOnlyCollection<string> Levels, IReadOnlyList<DatasetInfo> Datasets, IReadOnlyCollection<string> Languages,
    IReadOnlyCollection<string>? Layers = null, IReadOnlyCollection<string>? LiveLayers = null,
    IReadOnlyDictionary<string, string>? PlaceLevels = null);

/// <summary>
/// The checks of one content entry (ADR-0063): its shape (ids, words, texts in every language, a known mode, theme,
/// line or grouping), then every dataset, indicator, level and period against the build's catalog. Each problem in
/// words; none: the entry is published.
/// </summary>
public static partial class ContentChecks
{
    private static readonly HashSet<string> Modes = ConstantsOf(typeof(RankingMode));
    private static readonly HashSet<string> Themes = ConstantsOf(typeof(CorrelationThemes));
    private static readonly HashSet<string> Lines = ConstantsOf(typeof(CorrelationLines));
    private static readonly HashSet<string> Groupings = ConstantsOf(typeof(GroupsBy));
    private static readonly HashSet<string> GapMeasures = ConstantsOf(typeof(GapsMeasures));
    private static readonly HashSet<string> GapChanges = ConstantsOf(typeof(GapsChanges));
    private static readonly HashSet<string> Directions = ConstantsOf(typeof(StandoutDirections));
    private static readonly HashSet<string> Shows = ConstantsOf(typeof(DistanceShows));
    private static readonly HashSet<string> RelationModes = ConstantsOf(typeof(RelationsModes));
    private static readonly HashSet<string> Ops = ConstantsOf(typeof(AxisOps));
    private static readonly HashSet<string> Schedules = ConstantsOf(typeof(ContentSchedules));

    /// <summary>Problems of a text: no English, a language that is not the catalog's, a language missing or blank.</summary>
    public static IEnumerable<string> TextProblems(string role, IReadOnlyDictionary<string, string> text, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(text);
        ArgumentNullException.ThrowIfNull(catalog);
        foreach (var language in text.Keys.Where(l => !catalog.Languages.Contains(l)))
        {
            yield return $"{role}: '{language}' is not a catalog language";
        }

        foreach (var language in catalog.Languages.Where(l => string.IsNullOrWhiteSpace(text.GetValueOrDefault(l))))
        {
            yield return $"{role} needs its '{language}' text";
        }
    }

    /// <summary>Problems of a level's word (a plural or a coverage label).</summary>
    public static IEnumerable<string> LevelWordProblems(string role, string level, IReadOnlyDictionary<string, string> text, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        if (!catalog.Levels.Contains(level))
        {
            yield return $"{role}: level '{level}' is not a level of {catalog.CountryCode}";
        }

        foreach (var problem in TextProblems(role, text, catalog))
        {
            yield return problem;
        }
    }

    public static IEnumerable<string> Problems(ContentKpi kpi, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(kpi);
        return TextProblems("label", kpi.Label, catalog)
            .Concat(That(IconRegex().IsMatch(kpi.Icon), $"icon '{kpi.Icon}' is not an icon name"))
            .Concat(That(kpi.Lag >= 1, "lag must be at least 1"))
            .Concat(IndicatorProblems("indicator", kpi.Ref, null, null, catalog));
    }

    /// <summary>
    /// Problems of a key event (ADR-0093): a real day as <c>yyyy-MM-dd</c>, a label in every language, an icon name, and a
    /// source named with an https page. A date, not a value: nothing in it is checked against the catalog.
    /// </summary>
    public static IEnumerable<string> Problems(ContentEvent keyEvent, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(keyEvent);
        var dated = DateOnly.TryParseExact(keyEvent.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);
        var linked = Uri.TryCreate(keyEvent.SourceUrl, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps;
        return TextProblems("label", keyEvent.Label, catalog)
            .Concat(That(dated, $"date '{keyEvent.Date}' is not a day written yyyy-MM-dd"))
            .Concat(That(IconRegex().IsMatch(keyEvent.Icon), $"icon '{keyEvent.Icon}' is not an icon name"))
            .Concat(That(!string.IsNullOrWhiteSpace(keyEvent.SourceName), "sourceName is blank"))
            .Concat(That(linked, $"sourceUrl '{keyEvent.SourceUrl}' is not an https address"));
    }

    /// <summary>
    /// Problems of a written view (ADR-0104): kebab-case ids, each figure's once; every text in every language; at least one
    /// published indicator or map layer per figure; every layer it names in the catalog; a start before its end.
    /// </summary>
    public static IEnumerable<string> Problems(ContentView view, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(view);
        var twice = view.Figures.GroupBy(f => f.Id, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => $"figure '{g.Key}' is listed twice");
        return That(view.Figures.Count > 0 || view.Texts is { Count: > 0 }, "it has no figures and no texts")
            .Concat(twice)
            .Concat(TextsProblems("text", view.Texts, catalog))
            .Concat(view.Figures.SelectMany(f => FigureProblems(f, catalog)));
    }

    private static IEnumerable<string> FigureProblems(ContentFigure figure, ContentCatalog catalog)
    {
        var role = $"figure '{figure.Id}'";
        return That(IsId(figure.Id), $"{role}: its id must be lower-case words joined by '-'")
            .Concat(That(figure.Refs.Count > 0 || NamesALayer(figure), $"{role} names no indicator and no map layer"))
            .Concat(That(figure.Icon is null || IconRegex().IsMatch(figure.Icon), $"{role}: icon '{figure.Icon}' is not an icon name"))
            .Concat(That(figure.From is null || figure.To is null || figure.From <= figure.To, $"{role}: from {figure.From} is after to {figure.To}"))
            .Concat((figure.Layers ?? []).Where(l => !(catalog.Layers?.Contains(l) ?? false)).Select(l => $"{role}: layer '{l}' is not a map layer in the catalog for {catalog.CountryCode}"))
            .Concat((figure.Scheduled ?? []).Where(s => !Schedules.Contains(s)).Select(s => $"{role}: unknown scheduled layer '{s}'"))
            .Concat((figure.Live ?? []).Where(l => !(catalog.LiveLayers?.Contains(l) ?? false)).Select(l => $"{role}: '{l}' is not a live layer of {catalog.CountryCode}"))
            .Concat(figure.Label is null ? [] : TextProblems($"{role} label", figure.Label, catalog))
            .Concat(TextsProblems($"{role} text", figure.Texts, catalog))
            .Concat(PlaceProblems(role, figure, catalog))
            .Concat(figure.Refs.SelectMany(r => IndicatorProblems(role, r, null, null, catalog)));
    }

    /// <summary>
    /// The places a chart opens with (ADR-0145): one to six, each once, published, and at a level every indicator of the figure has;
    /// the others of the level behind them only when the figure names places.
    /// </summary>
    private static IEnumerable<string> PlaceProblems(string role, ContentFigure figure, ContentCatalog catalog)
    {
        if (figure.Places is not { } places)
        {
            return That(figure.Others is null, $"{role}: others needs places");
        }

        var datasets = figure.Refs.Select(r => catalog.Datasets.FirstOrDefault(d => d.Id == r.DatasetId)).OfType<DatasetInfo>().ToList();
        return That(places.Count is >= 1 and <= ContentFigure.MaxPlaces, $"{role} names {places.Count} places, not 1 to {ContentFigure.MaxPlaces}")
            .Concat(That(places.Distinct(StringComparer.Ordinal).Count() == places.Count, $"{role} names a place twice"))
            .Concat(places.SelectMany(p => catalog.PlaceLevels?.GetValueOrDefault(p) is not { } level
                ? [$"{role}: '{p}' is not a place of {catalog.CountryCode}"]
                : datasets.Where(d => !d.GeoLevels.Contains(level)).Select(d => $"{role}: dataset '{d.Id}' is not published at the level of '{p}' ({level})")));
    }

    private static bool NamesALayer(ContentFigure figure) =>
        figure.Layers is { Count: > 0 } || figure.Scheduled is { Count: > 0 } || figure.Live is { Count: > 0 };

    private static IEnumerable<string> TextsProblems(
        string role, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? texts, ContentCatalog catalog) =>
        (texts ?? new Dictionary<string, IReadOnlyDictionary<string, string>>()).SelectMany(t => TextProblems($"{role} '{t.Key}'", t.Value, catalog));

    public static IEnumerable<string> Problems(ContentRanking ranking, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(ranking);
        return TextProblems("title", ranking.Title, catalog)
            .Concat(That(Modes.Contains(ranking.Mode), $"unknown mode '{ranking.Mode}'"))
            .Concat(That(ranking.Lag is null or >= 1, "lag must be at least 1"))
            .Concat(That(ranking.Mode == RankingMode.Value || ranking.Lag is not null, $"mode '{ranking.Mode}' needs a lag"))
            .Concat(IndicatorProblems("indicator", ranking.Ref, null, null, catalog));
    }

    public static IEnumerable<string> Problems(CorrelationEntry example, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(example);
        ArgumentNullException.ThrowIfNull(catalog);
        var problems = ExampleTexts(example.Title, example.Question, example.LookFor, example.Caveats, catalog)
            .Concat(That(example.Theme is null || Themes.Contains(example.Theme), $"unknown theme '{example.Theme}'"))
            .Concat(That(example.Line is null || Lines.Contains(example.Line), $"unknown line '{example.Line}'"))
            .Concat(LevelProblems(example.Level, catalog))
            .Concat(IndicatorProblems("x", example.X.Ref, example.X.Period, example.Level, catalog))
            .Concat(CombineProblems("x", example.X, example.Level, catalog))
            .Concat(IndicatorProblems("y", example.Y.Ref, example.Y.Period, example.Level, catalog))
            .Concat(CombineProblems("y", example.Y, example.Level, catalog));
        if (example.Z is { } z)
        {
            problems = problems.Concat(IndicatorProblems("z", z.Ref, z.Period, example.Level, catalog))
                .Concat(CombineProblems("z", z, example.Level, catalog));
        }

        if (example.YFrom is { } from)
        {
            problems = problems.Concat(IndicatorProblems("yFrom", example.Y.Ref, from, null, catalog));
        }

        if (example.XFrom is { } xFrom)
        {
            problems = problems.Concat(IndicatorProblems("xFrom", example.X.Ref, xFrom, null, catalog));
        }

        return problems;
    }

    public static IEnumerable<string> Problems(GroupsEntry example, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(example);
        ArgumentNullException.ThrowIfNull(catalog);
        var byIndicator = example.By == GroupsBy.Indicator;
        var problems = ExampleTexts(example.Title, example.Question, example.LookFor, example.Caveats, catalog)
            .Concat(That(Groupings.Contains(example.By), $"unknown grouping '{example.By}'"))
            .Concat(That(byIndicator == (example.ByIndicator is not null), "byIndicator is given exactly when 'by' is 'indicator'"))
            .Concat(LevelProblems(example.Level, catalog))
            .Concat(IndicatorProblems("indicator", example.Indicator.Ref, example.Indicator.Period, example.Level, catalog));
        if (example.ByIndicator is { } by)
        {
            problems = problems.Concat(IndicatorProblems("byIndicator", by.Ref, by.Period, example.Level, catalog));
        }

        return problems;
    }

    /// <summary>
    /// A Gaps example (wave 21): its texts, theme, measure and change; the start and the change only with catching up;
    /// a ranked indicator (never sensitive or categorical, ADR-0048: the tab never offers one) of a dataset published at
    /// the level; the Lorenz period and the start among the dataset's periods, the start before its latest.
    /// </summary>
    public static IEnumerable<string> Problems(GapsEntry example, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(example);
        ArgumentNullException.ThrowIfNull(catalog);
        var catchUp = example.CatchUp == true;
        var problems = ExampleTexts(example.Title, example.Question, example.LookFor, example.Caveats, catalog)
            .Concat(That(example.Theme is null || Themes.Contains(example.Theme), $"unknown theme '{example.Theme}'"))
            .Concat(That(example.Measure is null || GapMeasures.Contains(example.Measure), $"unknown measure '{example.Measure}'"))
            .Concat(That(example.Change is null || GapChanges.Contains(example.Change), $"unknown change '{example.Change}'"))
            .Concat(That(example.CatchUp is null or true, "catchUp is true or left out"))
            .Concat(That(catchUp || (example.From is null && example.Change is null), "from and change need catchUp"))
            .Concat(LevelProblems(example.Level, catalog))
            .Concat(IndicatorProblems("indicator", example.Indicator, example.Period, example.Level, catalog))
            .Concat(RankedProblems(example.Indicator, catalog));
        if (example.From is { } from)
        {
            problems = problems.Concat(IndicatorProblems("from", example.Indicator, from, null, catalog));
            var dataset = catalog.Datasets.FirstOrDefault(d => d.Id == example.Indicator.DatasetId);
            if (dataset is not null && dataset.Periods.Count > 0 && dataset.Periods[^1] == from)
            {
                problems = problems.Concat([$"from period '{from}' is the latest of dataset '{dataset.Id}' (nothing to catch up to)"]);
            }
        }

        return problems;
    }

    /// <summary>A Neighbours example (ADR-0145): its texts and theme, an indicator that is no code, its level and period.</summary>
    public static IEnumerable<string> Problems(ClustersEntry example, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(example);
        ArgumentNullException.ThrowIfNull(catalog);
        return ExampleTexts(example.Title, example.Question, example.LookFor, example.Caveats, catalog)
            .Concat(ThemeProblems(example.Theme))
            .Concat(LevelProblems(example.Level, catalog))
            .Concat(IndicatorProblems("indicator", example.Indicator, example.Period, example.Level, catalog))
            .Concat(That(Definition(example.Indicator, catalog)?.Categories is not { Count: > 0 }, $"indicator '{example.Indicator.IndicatorId}' is categorical; its codes cannot be compared"));
    }

    /// <summary>A Stand-outs example (ADR-0145): its texts, theme and side, a ranked and observed indicator (ADR-0048, ADR-0087) at its level.</summary>
    public static IEnumerable<string> Problems(StandoutsEntry example, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(example);
        ArgumentNullException.ThrowIfNull(catalog);
        return ExampleTexts(example.Title, example.Question, example.LookFor, example.Caveats, catalog)
            .Concat(ThemeProblems(example.Theme))
            .Concat(That(example.Direction is null || Directions.Contains(example.Direction), $"unknown direction '{example.Direction}'"))
            .Concat(LevelProblems(example.Level, catalog))
            .Concat(IndicatorProblems("indicator", example.Indicator, null, example.Level, catalog))
            .Concat(RankedProblems(example.Indicator, catalog))
            .Concat(That(Definition(example.Indicator, catalog)?.Kind is null, $"indicator '{example.Indicator.IndicatorId}' is modelled; only observed ones are fitted"));
    }

    /// <summary>
    /// A Relations example (ADR-0145): its texts, theme and mode; one to six other indicators exactly when explaining, categories the
    /// catalog's datasets have only when listing; every indicator a rate at its level, named once; justice never with civic life or
    /// identity (ADR-0048).
    /// </summary>
    public static IEnumerable<string> Problems(RelationsEntry example, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(example);
        ArgumentNullException.ThrowIfNull(catalog);
        var explain = example.Mode == RelationsModes.Explain;
        var others = example.Others ?? [];
        var all = others.Prepend(example.Indicator).ToList();
        var sensitivities = all.Select(i => Definition(i, catalog)?.Sensitivity).OfType<string>().ToHashSet(StringComparer.Ordinal);
        return ExampleTexts(example.Title, example.Question, example.LookFor, example.Caveats, catalog)
            .Concat(ThemeProblems(example.Theme))
            .Concat(That(RelationModes.Contains(example.Mode), $"unknown mode '{example.Mode}'"))
            .Concat(That(explain ? others.Count is >= 1 and <= RelationsExample.MaxOthers : example.Others is null, $"others: 1 to {RelationsExample.MaxOthers} with '{RelationsModes.Explain}', none otherwise"))
            .Concat(That(!explain || example.Categories is null, $"categories need mode '{RelationsModes.With}'"))
            .Concat((example.Categories ?? []).Where(c => catalog.Datasets.All(d => d.Category != c)).Select(c => $"category '{c}' has no dataset"))
            .Concat(LevelProblems(example.Level, catalog))
            .Concat(That(all.Distinct().Count() == all.Count, "an indicator is named twice"))
            .Concat(all.SelectMany(i => IndicatorProblems("indicator", i, null, example.Level, catalog)))
            .Concat(all.Where(i => Definition(i, catalog) is { } d && (d.Aggregation == "sum" || d.Kind is not null || d.Categories is { Count: > 0 }))
                .Select(i => $"indicator '{i.IndicatorId}' is a total, a model or a code; the tab compares observed rates"))
            .Concat(That(!sensitivities.Contains("justice") || sensitivities.Count == 1, "justice is never set beside civic life or identity"));
    }

    /// <summary>
    /// A Distance example (ADR-0146): its texts, theme and what it draws; a ranked indicator (ADR-0048) at its periods, the earlier before
    /// the later one; a change needs the earlier period. Its level is that of the distances, which the app reads.
    /// </summary>
    public static IEnumerable<string> Problems(DistancesEntry example, ContentCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(example);
        ArgumentNullException.ThrowIfNull(catalog);
        var periods = catalog.Datasets.FirstOrDefault(d => d.Id == example.Indicator.DatasetId)?.Periods ?? [];
        var to = example.Period ?? (periods.Count > 0 ? periods[^1] : null);
        return ExampleTexts(example.Title, example.Question, example.LookFor, example.Caveats, catalog)
            .Concat(ThemeProblems(example.Theme))
            .Concat(That(example.Show is null || Shows.Contains(example.Show), $"unknown show '{example.Show}'"))
            .Concat(That(example.Show != DistanceShows.Change || example.From is not null, "a change needs from"))
            .Concat(IndicatorProblems("indicator", example.Indicator, example.Period, null, catalog))
            .Concat(example.From is { } from ? IndicatorProblems("from", example.Indicator, from, null, catalog) : [])
            .Concat(That(example.From is null || to is null || string.CompareOrdinal(example.From, to) < 0, $"from '{example.From}' is not before '{to}'"))
            .Concat(RankedProblems(example.Indicator, catalog));
    }

    private static IEnumerable<string> ThemeProblems(string? theme) => That(theme is null || Themes.Contains(theme), $"unknown theme '{theme}'");

    private static IndicatorDefinition? Definition(ContentIndicator indicator, ContentCatalog catalog) =>
        catalog.Datasets.FirstOrDefault(d => d.Id == indicator.DatasetId)?.Indicators.FirstOrDefault(i => i.Id == indicator.IndicatorId);

    /// <summary>Whether an id is lower-case words joined by '-' (an example's id).</summary>
    public static bool IsId(string id) => IdRegex().IsMatch(id);

    private static IEnumerable<string> ExampleTexts(
        IReadOnlyDictionary<string, string> title, IReadOnlyDictionary<string, string> question, IReadOnlyDictionary<string, string> lookFor,
        IReadOnlyList<IReadOnlyDictionary<string, string>>? caveats, ContentCatalog catalog) =>
        TextProblems("title", title, catalog)
            .Concat(TextProblems("question", question, catalog))
            .Concat(TextProblems("lookFor", lookFor, catalog))
            .Concat(That(caveats is null || caveats.Count > 0, "caveats is empty (leave it out)"))
            .Concat((caveats ?? []).SelectMany((c, i) => TextProblems($"caveat {i + 1}", c, catalog)));

    private static IEnumerable<string> LevelProblems(string level, ContentCatalog catalog) =>
        That(catalog.Levels.Contains(level), $"level '{level}' is not a level of {catalog.CountryCode}");

    /// <summary>
    /// The dataset is published for the country (not failed), has the indicator, is published at the level (when one is
    /// given) and has the period (when one is given).
    /// </summary>
    private static IEnumerable<string> IndicatorProblems(string role, ContentIndicator indicator, string? period, string? level, ContentCatalog catalog)
    {
        var dataset = catalog.Datasets.FirstOrDefault(d => d.Id == indicator.DatasetId);
        if (dataset is null || dataset.CountryCode != catalog.CountryCode || dataset.Status == DatasetStatus.Failed)
        {
            yield return $"{role} dataset '{indicator.DatasetId}' is not in the catalog for {catalog.CountryCode}";
            yield break;
        }

        if (dataset.Indicators.All(i => i.Id != indicator.IndicatorId))
        {
            yield return $"{role} indicator '{indicator.IndicatorId}' is not an indicator of dataset '{dataset.Id}'";
        }

        if (level is not null && catalog.Levels.Contains(level) && !dataset.GeoLevels.Contains(level))
        {
            yield return $"{role} dataset '{dataset.Id}' is not published at level '{level}'";
        }

        if (period is not null && !dataset.Periods.Contains(period))
        {
            yield return $"{role} period '{period}' is not a period of dataset '{dataset.Id}'";
        }
    }

    /// <summary>
    /// A computed axis (ADR-0092): a known operation, the second indicator published at the level and at its period (the
    /// axis's own when none is given), and for <c>minus</c> both indicators in one unit.
    /// </summary>
    private static IEnumerable<string> CombineProblems(string role, ContentAxis axis, string level, ContentCatalog catalog)
    {
        if (axis.Combine is not { } combine)
        {
            return [];
        }

        var unit = (ContentIndicator i) => catalog.Datasets.FirstOrDefault(d => d.Id == i.DatasetId)?.Indicators.FirstOrDefault(d => d.Id == i.IndicatorId)?.Unit;
        var units = (A: unit(axis.Ref), B: unit(combine.With));
        return That(Ops.Contains(combine.Op), $"{role} combine: unknown op '{combine.Op}'")
            .Concat(IndicatorProblems($"{role} combine.with", combine.With, combine.Period ?? axis.Period, level, catalog))
            .Concat(That(
                combine.Op != AxisOps.Minus || units.A is null || units.B is null || units.A == units.B,
                $"{role} combine: minus needs one unit, not '{units.A}' and '{units.B}'"));
    }

    /// <summary>A sensitive or categorical indicator (ADR-0048): never ranked, so no tab that compares places offers it.</summary>
    private static IEnumerable<string> RankedProblems(ContentIndicator indicator, ContentCatalog catalog)
    {
        var definition = Definition(indicator, catalog);
        if (definition?.Sensitivity is not null)
        {
            yield return $"indicator '{indicator.IndicatorId}' is sensitive ({definition.Sensitivity}); places are never ranked by it";
        }

        if (definition?.Categories is { Count: > 0 })
        {
            yield return $"indicator '{indicator.IndicatorId}' is categorical; places are never ranked by it";
        }
    }

    private static IEnumerable<string> That(bool condition, string problem) => condition ? [] : [problem];

    private static HashSet<string> ConstantsOf(Type type) =>
        type.GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (string)f.GetRawConstantValue()!)
            .ToHashSet(StringComparer.Ordinal);

    [GeneratedRegex("^[a-z][a-z0-9]*(-[a-z0-9]+)*$")]
    private static partial Regex IdRegex();

    [GeneratedRegex("^[a-z][a-z0-9_]*$")]
    private static partial Regex IconRegex();
}
