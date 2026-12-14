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
        check.That(file.SeriesBreaks is null || file.SeriesBreaks.Count > 0, "'seriesBreaks' is empty.");
        check.Unique((file.SeriesBreaks ?? []).Select(b => b.Year.ToString(System.Globalization.CultureInfo.InvariantCulture)), "'seriesBreaks' year");
        var breakLabels = new Dictionary<string, LocalisedText>(StringComparer.Ordinal);
        foreach (var seriesBreak in file.SeriesBreaks ?? [])
        {
            check.That(seriesBreak.Year > (file.FirstYear ?? TempoLocalityBuilder.FromYear) && seriesBreak.Year <= 2100,
                $"'seriesBreaks' year {seriesBreak.Year} must fall after the first year published.");
            check.That(CodeRegex().IsMatch(seriesBreak.Code), $"'seriesBreaks' code '{seriesBreak.Code}' must be lower_snake_case.");
            check.That(!breakLabels.TryGetValue(seriesBreak.Code, out var label) || label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal).SequenceEqual(seriesBreak.Label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal)),
                $"'seriesBreaks' code '{seriesBreak.Code}' has two labels; one flag code has one label.");
            breakLabels[seriesBreak.Code] = seriesBreak.Label;
        }

        var spec = new TempoLocalitySpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags,
            [
                .. file.Indicators.Select(i => new TempoIndicator(i.Matrix, i.Option,
                    check.Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with { Kind = check.IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario, Sensitivity = check.SensitivityOf(i.Id, i.Sensitivity, i.Direction), MoneyBasis = check.MoneyBasisOf(i.Id, i.MoneyBasis), Concept = check.ConceptOf(i.Id, i.Concept), Reference = check.ReferenceOf(i.Id, i.Reference), Table = TempoClient.Table(i.Matrix), Listing = check.ListingOf(i.Id, i.Aggregation, i.MoneyBasis, i.Listing) })),
            ],
            [.. file.Notes.Select((n, index) => check.Text(n, $"notes[{index}]"))],
            file.SumOver,
            file.FirstYear,
            file.SeriesBreaks?.Select(b => new SeriesBreak(b.Year, b.Code, check.Text(b.Label, $"seriesBreaks {b.Year} label"))).ToList(),
            file.YearOption);
        return new SpecFileResult(file.Id, file.Category, spec, [.. spec.Indicators.Select(i => i.Definition)], file.Checks);
    }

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
/// <param name="SeriesBreaks">Breaks INS states in words or its census rebases show: every value of each year gets that break's flag; one code, one label.</param>
/// <param name="YearOption">
/// The word that starts the yearly options of a period dimension that mixes years and months ("Anul": "Anul 2015" is
/// read, "Luna ianuarie 2015" is not; SOM101E's "Perioade"). Only for matrices whose notes say what the year's value is.
/// </param>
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
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);
