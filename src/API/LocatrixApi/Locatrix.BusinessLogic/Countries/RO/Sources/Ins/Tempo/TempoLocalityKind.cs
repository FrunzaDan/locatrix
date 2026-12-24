using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// The <c>tempo-locality</c> spec files (ADR-0031): an INS TEMPO matrix by [category,] county and locality, read into a
/// <see cref="TempoLocalitySpec"/> and built by one <see cref="TempoLocalityBuilder"/> per file. Each matrix holds
/// options (one indicator each) or a single indicator; series breaks have one label per code.
/// </summary>
public sealed partial class TempoLocalityKind : SpecKind<TempoLocalitySpecFile, TempoLocalitySpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "tempo-locality";

    public override string Kind => Name;

    protected override SpecFileResult Read(TempoLocalitySpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(file.Indicators.Count > 0, "'indicators' is empty.");
        check.Unique(file.Indicators.Select(i => i.Id), "indicator id");
        check.That(file.Indicators.All(i => i.Fixed is null), "an indicator's 'fixed' is read by tempo-county files only.");
        foreach (var matrix in file.Indicators.GroupBy(i => i.Matrix, StringComparer.Ordinal))
        {
            check.That(TempoMatrixRegex().IsMatch(matrix.Key), $"'{matrix.Key}' is not a TEMPO matrix code (such as LOC104B).");
            var withOption = matrix.Count(i => i.Option is not null);
            check.That(withOption == 0 ? matrix.Count() == 1 : withOption == matrix.Count(),
                $"matrix {matrix.Key}: either every indicator names its 'option' (the category), or the matrix has no category and holds one indicator.");
            check.Unique(matrix.Where(i => i.Option is not null).Select(i => i.Option!), $"option of matrix {matrix.Key}");
        }

        check.That(file.FirstYear is null or >= 1900 and <= 2100, $"'firstYear' {file.FirstYear} is not a plausible year.");
        check.That(file.SumOver is null || (file.SumOver.Count > 0 && file.SumOver.All(s => !string.IsNullOrWhiteSpace(s))), "'sumOver' needs dimension labels.");
        check.That(file.YearOption is null || YearOptionRegex().IsMatch(file.YearOption), $"'yearOption' '{file.YearOption}' must be one word that starts the yearly options' labels (such as \"Anul\").");
        CheckBreaks(check, file.SeriesBreaks, file.Indicators, file.FirstYear ?? TempoLocalityBuilder.FromYear);

        var spec = new TempoLocalitySpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags,
            [
                .. file.Indicators.Select(i => new TempoIndicator(i.Matrix, i.Option,
                    check.Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with { Kind = check.IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario, Sensitivity = check.SensitivityOf(i.Id, i.Sensitivity, i.Direction), MoneyBasis = check.MoneyBasisOf(i.Id, i.MoneyBasis), Concept = check.ConceptOf(i.Id, i.Concept), Reference = check.ReferenceOf(i.Id, i.Reference), Table = TempoClient.Table(i.Matrix), Listing = check.ListingOf(i.Id, i.Aggregation, i.MoneyBasis, i.Listing) }, null, Breaks(check, i.SeriesBreaks, $"indicator {i.Id} "))),
            ],
            [.. file.Notes.Select((n, index) => check.Text(n, $"notes[{index}]"))],
            file.SumOver,
            file.FirstYear,
            Breaks(check, file.SeriesBreaks, ""),
            file.YearOption,
            PlaceFlags(check, file));
        return new SpecFileResult(file.Id, file.Category, spec, [.. spec.Indicators.Select(i => i.Definition)], file.Checks);
    }

    /// <summary>
    /// Checks the breaks of the whole file and of single indicators: plausible years after <paramref name="firstYear"/>, one a
    /// year for each indicator, and one label for a code across the file.
    /// </summary>
    internal static void CheckBreaks(
        SpecFileChecker check, IReadOnlyList<SeriesBreakSpecFile>? file, IReadOnlyList<TempoIndicatorSpecFile> indicators, int firstYear)
    {
        check.That(file is null || file.Count > 0, "'seriesBreaks' is empty.");
        Dictionary<string, LocalisedText> labels = new(StringComparer.Ordinal);
        void Check(IReadOnlyList<SeriesBreakSpecFile> breaks, string where)
        {
            foreach (var seriesBreak in breaks)
            {
                check.That(seriesBreak.Year > firstYear && seriesBreak.Year <= 2100, $"{where}'seriesBreaks' year {seriesBreak.Year} must fall after the first year published.");
                check.That(CodeRegex().IsMatch(seriesBreak.Code), $"{where}'seriesBreaks' code '{seriesBreak.Code}' must be lower_snake_case.");
                check.That(!labels.TryGetValue(seriesBreak.Code, out var label) || Texts(label).SequenceEqual(Texts(seriesBreak.Label)),
                    $"{where}'seriesBreaks' code '{seriesBreak.Code}' has two labels; one flag code has one label.");
                labels[seriesBreak.Code] = seriesBreak.Label;
            }
        }

        static IEnumerable<string> Years(IEnumerable<SeriesBreakSpecFile>? breaks) => (breaks ?? []).Select(b => b.Year.ToString(System.Globalization.CultureInfo.InvariantCulture));
        static IEnumerable<KeyValuePair<string, string>> Texts(LocalisedText text) => text.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal);
        check.Unique(Years(file), "'seriesBreaks' year");
        Check(file ?? [], "");
        foreach (var indicator in indicators.Where(i => i.SeriesBreaks is not null))
        {
            check.That(indicator.SeriesBreaks!.Count > 0, $"indicator {indicator.Id}: 'seriesBreaks' is empty.");
            check.Unique(Years(file).Concat(Years(indicator.SeriesBreaks)), $"indicator {indicator.Id}: 'seriesBreaks' year");
            Check(indicator.SeriesBreaks, $"indicator {indicator.Id}: ");
        }
    }

    /// <summary>Checks the flags of single places (their years, codes and labels) and reads them.</summary>
    private static List<PlaceFlag>? PlaceFlags(SpecFileChecker check, TempoLocalitySpecFile file)
    {
        if (file.PlaceFlags is not { } flags)
        {
            return null;
        }

        check.That(flags.Count > 0, "'placeFlags' is empty.");
        check.Unique(flags.Select(f => f.Code), "'placeFlags' code");
        var breaks = (file.SeriesBreaks ?? []).Concat(file.Indicators.SelectMany(i => i.SeriesBreaks ?? [])).Select(b => b.Code).ToHashSet(StringComparer.Ordinal);
        foreach (var flag in flags)
        {
            check.That(CodeRegex().IsMatch(flag.Code), $"'placeFlags' code '{flag.Code}' must be lower_snake_case.");
            check.That(!breaks.Contains(flag.Code), $"'placeFlags' code '{flag.Code}' is also the code of a series break; one flag code has one meaning.");
            check.That(flag.Places.Count > 0 && flag.Places.All(p => !string.IsNullOrWhiteSpace(p)), $"'placeFlags' {flag.Code}: 'places' needs place ids.");
            check.Unique(flag.Places, $"'placeFlags' {flag.Code}: place");
            check.That(flag.Years.Count > 0 && flag.Years.All(y => y.From >= 1900 && y.From <= y.To && y.To <= 2100), $"'placeFlags' {flag.Code}: 'years' needs spans with 'from' no later than 'to'.");
        }

        return [.. flags.Select(f => new PlaceFlag(f.Places, [.. f.Years.Select(y => new YearSpan(y.From, y.To))], f.Code, check.Text(f.Label, $"placeFlags {f.Code} label")))];
    }

    internal static List<SeriesBreak>? Breaks(SpecFileChecker check, IReadOnlyList<SeriesBreakSpecFile>? breaks, string where) =>
        breaks?.Select(b => new SeriesBreak(b.Year, b.Code, check.Text(b.Label, $"{where}seriesBreaks {b.Year} label"))).ToList();

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<TempoLocalitySpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new TempoLocalityBuilder(sp.GetRequiredService<TempoClient>(), spec));
        }
    }

    /// <summary>A TEMPO period word such as "Anul": a capital letter, then lower-case letters.</summary>
    [GeneratedRegex("^[A-Z][a-z]+$")]
    private static partial Regex YearOptionRegex();
}

/// <summary>A dataset from INS TEMPO matrices laid out by [category,] county and locality.</summary>
/// <param name="FirstYear">First year published; absent: 2015.</param>
/// <param name="SumOver">Dimensions without a "Total" option whose options are added up (e.g. "Forme de proprietate").</param>
/// <param name="SeriesBreaks">
/// Breaks INS states in words or its census rebases show: every value of each year gets that break's flag; one code, one
/// label. A break of one indicator only stands with that indicator (<see cref="TempoIndicatorSpecFile.SeriesBreaks"/>).
/// </param>
/// <param name="YearOption">
/// The word that starts the yearly options of a period dimension that mixes years and months ("Anul": "Anul 2015" is
/// read, "Luna ianuarie 2015" is not; SOM101E's "Perioade"). Only for matrices whose notes say what the year's value is.
/// </param>
/// <param name="PlaceFlags">What INS says about the values of some places in some years only; see <see cref="PlaceFlag"/>.</param>
public sealed record TempoLocalitySpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    int? FirstYear = null,
    IReadOnlyList<string>? SumOver = null,
    IReadOnlyList<SeriesBreakSpecFile>? SeriesBreaks = null,
    string? YearOption = null,
    IReadOnlyList<PlaceFlagSpecFile>? PlaceFlags = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);
