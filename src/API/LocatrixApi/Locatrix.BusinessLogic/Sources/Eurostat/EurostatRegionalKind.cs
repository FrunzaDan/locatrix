using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Sources.Eurostat;

/// <summary>
/// The <c>eurostat-regional</c> spec files (ADR-0031): an annual Eurostat table at NUTS level, read into a
/// <see cref="EurostatDatasetSpec"/> and built by one <see cref="EurostatRegionalBuilder"/> per file. Every indicator
/// fixes the same further dimensions (ADR-0035); series breaks have one label per code.
/// </summary>
public sealed partial class EurostatRegionalKind : SpecKind<EurostatRegionalSpecFile, EurostatDatasetSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "eurostat-regional";

    public override string Kind => Name;

    protected override SpecFileResult Read(EurostatRegionalSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(EurostatCodeRegex().IsMatch(file.EurostatCode), $"'{file.EurostatCode}' is not a Eurostat dataset code (such as demo_r_pjanaggr3).");
        check.That(file.SinceYear is >= 1900 and <= 2100, $"'sinceYear' {file.SinceYear} is not a plausible year.");
        check.That(file.GeoLevels.Count > 0, "'geoLevels' is empty.");
        foreach (var level in file.GeoLevels)
        {
            check.That(KnownLevels.Contains(level), $"unknown geography level '{level}'; known: {string.Join(", ", KnownLevels.Order(StringComparer.Ordinal))}.");
        }

        check.That(!string.IsNullOrWhiteSpace(file.IndicatorDimension) && file.IndicatorDimension is not ("geo" or "time"),
            "'indicatorDimension' must name the dimension that holds the indicators (not geo or time).");
        foreach (var (dimension, code) in file.Filters)
        {
            check.That(dimension is not ("geo" or "time") && dimension != file.IndicatorDimension && !string.IsNullOrWhiteSpace(code),
                $"filter '{dimension}' must fix another dimension than geo, time and the indicators' to a code.");
        }

        check.That(file.Indicators.Count > 0, "'indicators' is empty.");
        check.Unique(file.Indicators.Select(i => i.Id), "indicator id");
        check.That(file.Indicators.All(i => !string.IsNullOrWhiteSpace(i.Code)), "an indicator has no 'code'.");
        // Further breakdowns (ADR-0035): every indicator fixes the same other dimensions, so each cell has one indicator.
        var breakdowns = file.Indicators[0].Filters?.Keys.Order(StringComparer.Ordinal).ToList() ?? [];
        foreach (var i in file.Indicators)
        {
            var own = i.Filters ?? new Dictionary<string, string>();
            check.That(own.Keys.Order(StringComparer.Ordinal).SequenceEqual(breakdowns, StringComparer.Ordinal),
                $"indicator {i.Id}: 'filters' must name the same dimensions as the first indicator's ({(breakdowns.Count == 0 ? "none" : string.Join(", ", breakdowns))}).");
            foreach (var (dimension, code) in own)
            {
                check.That(dimension is not ("geo" or "time") && dimension != file.IndicatorDimension && !file.Filters.ContainsKey(dimension)
                     && !string.IsNullOrWhiteSpace(code),
                    $"indicator {i.Id}: filter '{dimension}' must fix a dimension other than geo, time, the indicators' and the file's filters to a code.");
            }
        }

        check.Unique(file.Indicators.Select(i => EurostatIndicator.KeyOf(i.Code, i.Filters)), "indicator code and filters");
        check.That(!file.SumCounties || file.GeoLevels.Contains("nuts3"), "'sumCounties' needs 'nuts3' in 'geoLevels'.");
        var breakLabels = new Dictionary<string, LocalisedText>(StringComparer.Ordinal);
        foreach (var i in file.Indicators)
        {
            check.That(i.SeriesBreaks is null || i.SeriesBreaks.Count > 0, $"indicator {i.Id}: 'seriesBreaks' is empty.");
            check.Unique((i.SeriesBreaks ?? []).Select(b => b.Year.ToString(System.Globalization.CultureInfo.InvariantCulture)), $"indicator {i.Id}: 'seriesBreaks' year");
            foreach (var seriesBreak in i.SeriesBreaks ?? [])
            {
                check.That(seriesBreak.Year > file.SinceYear && seriesBreak.Year <= 2100, $"indicator {i.Id}: 'seriesBreaks' year {seriesBreak.Year} must fall after 'sinceYear'.");
                check.That(CodeRegex().IsMatch(seriesBreak.Code), $"'seriesBreaks' code '{seriesBreak.Code}' must be lower_snake_case.");
                check.That(!breakLabels.TryGetValue(seriesBreak.Code, out var label) || label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal).SequenceEqual(seriesBreak.Label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal)),
                    $"'seriesBreaks' code '{seriesBreak.Code}' has two labels; one flag code has one label.");
                breakLabels[seriesBreak.Code] = seriesBreak.Label;
            }
        }

        var indicators = file.Indicators
            .Select(i => new EurostatIndicator(i.Code, i.Filters ?? new Dictionary<string, string>(),
                check.Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with { Kind = check.IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario, Sensitivity = check.SensitivityOf(i.Id, i.Sensitivity, i.Direction), MoneyBasis = check.MoneyBasisOf(i.Id, i.MoneyBasis), Concept = check.ConceptOf(i.Id, i.Concept), Reference = check.ReferenceOf(i.Id, i.Reference), Table = EurostatRegionalBuilder.Table(file.EurostatCode), Listing = check.ListingOf(i.Id, i.Aggregation, i.MoneyBasis, i.Listing) },
                i.AllowNegative,
                i.SeriesBreaks?.Select(b => new SeriesBreak(b.Year, b.Code, check.Text(b.Label, $"indicator {i.Id} seriesBreaks {b.Year} label"))).ToList()))
            .ToList();

        var spec = new EurostatDatasetSpec(
            file.Id, file.EurostatCode, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags,
            new Dictionary<string, string>(file.Filters, StringComparer.Ordinal), file.IndicatorDimension, indicators, file.SinceYear,
            file.GeoLevels,
            file.Notes?.Select((n, index) => check.Text(n, $"notes[{index}]")).ToList(),
            PlaceFlags.Read(check, file.PlaceFlags, file.Indicators.SelectMany(i => i.SeriesBreaks ?? []).Select(b => b.Code), file.Indicators.Select(i => i.Id)),
            file.SumCounties);
        return new SpecFileResult(file.Id, file.Category, spec, [.. spec.Indicators.Select(i => i.Definition)], file.Checks);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<EurostatDatasetSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new EurostatRegionalBuilder(spec));
        }
    }

    [GeneratedRegex("^[a-z0-9_]+$")]
    private static partial Regex EurostatCodeRegex();
}

/// <summary>An annual Eurostat table at NUTS level, one indicator per code of <see cref="IndicatorDimension"/>.</summary>
/// <param name="Filters">Fixed query filters (dimension → code), sent in file order.</param>
/// <param name="GeoLevels">The geography levels whose codes are asked for (e.g. country, nuts3).</param>
/// <param name="Notes">Published after the generated notes: caveats the table's metadata (ESMS) states.</param>
/// <param name="PlaceFlags">What is known about the values of some places in some years only; see <see cref="PlaceFlag"/>.</param>
/// <param name="SumCounties">
/// For a table with county rows only: each region and the country get the sum of their counties for the indicators that add
/// up, only when every county has a value.
/// </param>
public sealed record EurostatRegionalSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string EurostatCode,
    int SinceYear,
    IReadOnlyList<string> GeoLevels,
    IReadOnlyDictionary<string, string> Filters,
    string IndicatorDimension,
    IReadOnlyList<EurostatIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText>? Notes = null,
    IReadOnlyList<PlaceFlagSpecFile>? PlaceFlags = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null,
    bool SumCounties = false);

/// <param name="Filters">
/// The indicator's codes of further dimensions (dimension → code), for tables with more than one breakdown (sex, age,
/// unit); every indicator of a file names the same dimensions (ADR-0035).
/// </param>
/// <param name="AllowNegative">Values below zero are valid (a change or a balance); otherwise they are reported and left out.</param>
/// <param name="SeriesBreaks">
/// Breaks of this indicator that Eurostat states in its metadata but does not flag: every value of the year without a
/// flag of Eurostat's own gets this flag (one code, one label across the file).
/// </param>
public sealed record EurostatIndicatorSpecFile(
    string Code,
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    string Aggregation,
    int Decimals,
    string? Direction = null,
    IReadOnlyDictionary<string, string>? Filters = null,
    bool AllowNegative = false,
    string? Kind = null,
    string? Scenario = null,
    string? Sensitivity = null,
    string? MoneyBasis = null,
    IReadOnlyList<SeriesBreakSpecFile>? SeriesBreaks = null,
    string? Concept = null,
    CitedReferenceSpecFile? Reference = null,
    IndicatorListingSpecFile? Listing = null);
