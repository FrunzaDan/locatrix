using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// The <c>tempo-county</c> spec files (wave 14): an INS TEMPO matrix by [category,] county, read into a
/// <see cref="TempoCountySpec"/> and built by one <see cref="TempoCountyBuilder"/> per file. Indicators as in
/// <c>tempo-locality</c> (one matrix holds options or one indicator), optional first year and series breaks, and labels
/// that name no county with the place each stands for, and dimensions read at one fixed option.
/// </summary>
public sealed partial class TempoCountyKind : SpecKind<TempoCountySpecFile, TempoCountySpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "tempo-county";

    public override string Kind => Name;

    protected override SpecFileResult Read(TempoCountySpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(file.Indicators.Count > 0, "'indicators' is empty.");
        check.Unique(file.Indicators.Select(i => i.Id), "indicator id");
        foreach (var i in file.Indicators)
        {
            check.That(i.Fixed is null || i.Fixed.Count > 0, $"indicator {i.Id}: 'fixed' is empty.");
            foreach (var (dimension, option) in i.Fixed ?? new Dictionary<string, string>())
            {
                check.That(!string.IsNullOrWhiteSpace(dimension) && !string.IsNullOrWhiteSpace(option), $"indicator {i.Id}: a 'fixed' entry needs a dimension label and an option label.");
            }
        }

        // One query per matrix and set of fixed options; within it, the options of the category dimension name the indicators.
        foreach (var matrix in file.Indicators.GroupBy(i => (i.Matrix, Fixed: TempoCountyBuilder.FixedKey(i.Fixed), i.UnitOption)))
        {
            check.That(TempoMatrixRegex().IsMatch(matrix.Key.Matrix), $"'{matrix.Key.Matrix}' is not a TEMPO matrix code (such as TRN104F).");
            var withOption = matrix.Count(i => i.Option is not null);
            check.That(withOption == 0 ? matrix.Count() == 1 : withOption == matrix.Count(),
                $"matrix {matrix.Key.Matrix}: either every indicator names its 'option' (the category), or the matrix has no category and holds one indicator.");
            check.Unique(matrix.Where(i => i.Option is not null).Select(i => i.Option!), $"option of matrix {matrix.Key.Matrix}{(matrix.Key.Fixed.Length > 0 ? $" at {matrix.Key.Fixed}" : "")}");
        }

        foreach (var i in file.Indicators)
        {
            check.That(i.UnitOption is null || !string.IsNullOrWhiteSpace(i.UnitOption), $"indicator {i.Id}: 'unitOption' is empty.");
            if (i.ContinuedBy is { } next)
            {
                check.That(TempoMatrixRegex().IsMatch(next.Matrix) && next.Matrix != i.Matrix, $"indicator {i.Id}: 'continuedBy' needs another TEMPO matrix code, not '{next.Matrix}'.");
                check.That(next.FromYear is >= 1900 and <= 2100 && next.FromYear > (file.FirstYear ?? 0), $"indicator {i.Id}: 'continuedBy' fromYear {next.FromYear} must fall after the first year published.");
                check.That(next.Option is null || i.Option is not null, $"indicator {i.Id}: 'continuedBy' names an option, but the indicator has none.");
            }
        }

        check.That(file.Unplaced is null || !string.IsNullOrWhiteSpace(file.Unplaced.Label), "'unplaced' has no 'label'.");
        foreach (var i in file.Indicators.Where(i => i.PerUnitOf is not null))
        {
            check.That(i.Aggregation == "none" && i.PerUnitOf != i.Id && file.Indicators.Any(o => o.Id == i.PerUnitOf), $"indicator {i.Id}: 'perUnitOf' names another indicator of the file, for an average (aggregation none).");
        }

        check.That(file.FirstYear is null or >= 1900 and <= 2100, $"'firstYear' {file.FirstYear} is not a plausible year.");
        TempoLocalityKind.CheckBreaks(check, file.SeriesBreaks, file.Indicators, file.FirstYear ?? 1900);

        check.That(file.Fixed is null || file.Fixed.Count > 0, "'fixed' is empty.");
        check.Unique((file.Fixed ?? new Dictionary<string, string>()).Keys.Select(NameNormalizer.Key), "'fixed' dimension");
        foreach (var (dimension, option) in file.Fixed ?? new Dictionary<string, string>())
        {
            check.That(!string.IsNullOrWhiteSpace(dimension) && !string.IsNullOrWhiteSpace(option), "a 'fixed' entry needs a dimension label and an option label.");
        }

        check.That(file.Places is null || file.Places.Count > 0, "'places' is empty.");
        check.Unique((file.Places ?? []).Select(p => NameNormalizer.Key(p.Label)), "'places' label");
        var country = check.Location().CountryCode;
        foreach (var place in file.Places ?? [])
        {
            check.That(!string.IsNullOrWhiteSpace(place.Label), "a 'places' entry has no 'label'.");
            check.That(PlaceIdRegex().IsMatch(place.GeoId) && place.GeoId.StartsWith(country, StringComparison.Ordinal),
                $"'places' geoId '{place.GeoId}' must be a place id of the folder's country (such as {country}32).");
        }

        var spec = new TempoCountySpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags,
            [
                .. file.Indicators.Select(i => new TempoIndicator(i.Matrix, i.Option,
                    check.Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with { Kind = check.IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario, Sensitivity = check.SensitivityOf(i.Id, i.Sensitivity, i.Direction), MoneyBasis = check.MoneyBasisOf(i.Id, i.MoneyBasis), Concept = check.ConceptOf(i.Id, i.Concept), Reference = check.ReferenceOf(i.Id, i.Reference), Table = TempoClient.Table(i.Matrix), Listing = check.ListingOf(i.Id, i.Aggregation, i.MoneyBasis, i.Listing) }, i.Fixed, TempoLocalityKind.Breaks(check, i.SeriesBreaks, $"indicator {i.Id} "), i.UnitOption, i.ContinuedBy, i.PerUnitOf)),
            ],
            [.. file.Notes.Select((n, index) => check.Text(n, $"notes[{index}]"))],
            file.FirstYear,
            TempoLocalityKind.Breaks(check, file.SeriesBreaks, ""),
            file.Places?.Select(p => new TempoPlaceLabel(p.Label.Trim(), p.GeoId, check.Text(p.Note, $"places '{p.Label}' note"))).ToList(),
            file.Fixed,
            PlaceFlags.Read(check, file.PlaceFlags, TempoLocalityKind.BreakCodes(file.SeriesBreaks, file.Indicators), file.Indicators.Select(i => i.Id)),
            file.SumMonths,
            file.Unplaced is { } unplaced ? new TempoUnplaced(unplaced.Label.Trim(), check.Text(unplaced.Note, "unplaced note")) : null,
            ReadWithheld(check, file.Withheld, file.Indicators));
        return new SpecFileResult(file.Id, file.Category, spec, [.. spec.Indicators.Select(i => i.Definition)], file.Checks);
    }

    /// <summary>Checks and reads <c>withheld</c>, for <c>tempo-locality</c> too; null when the file has none.</summary>
    internal static List<TempoWithheld>? ReadWithheld(SpecFileChecker check, IReadOnlyList<TempoWithheldSpecFile>? withheld, IReadOnlyList<TempoIndicatorSpecFile> indicators)
    {
        check.That(withheld is null || withheld.Count > 0, "'withheld' is empty.");
        foreach (var w in withheld ?? [])
        {
            check.That(w.Places is { Count: > 0 } && w.Places.All(p => PlaceIdRegex().IsMatch(p)), "a 'withheld' entry needs place ids.");
            check.That(w.Year is >= 1900 and <= 2100, $"'withheld' year {w.Year} is not a plausible year.");
            check.That(w.ToYear is null || (w.ToYear > w.Year && w.ToYear <= 2100), $"'withheld' toYear {w.ToYear} is not after {w.Year}.");
            check.That(w.Indicators is null || (w.Indicators.Count > 0 && w.Indicators.All(id => indicators.Any(i => i.Id == id))), $"'withheld' {w.Year}: 'indicators' names indicators of the file.");
        }

        return withheld?.Select(w => new TempoWithheld(w.Places, w.Year, check.Text(w.Note, "withheld note"), w.ToYear, w.Indicators)).ToList();
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<TempoCountySpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new TempoCountyBuilder(sp.GetRequiredService<TempoClient>(), spec));
        }
    }

    /// <summary>A place id of the geography: a country code, then letters, digits or '_' (such as a region or a UAT id).</summary>
    [GeneratedRegex("^[A-Z]{2}[A-Z0-9_]*$")]
    private static partial Regex PlaceIdRegex();
}

/// <summary>
/// A dataset from INS TEMPO matrices laid out by [category,] county (with INS's development regions and national total
/// when the matrix has them), per year: <see cref="TempoCountyBuilder"/>.
/// </summary>
/// <param name="FirstYear">First year published; absent: every year the matrix gives.</param>
/// <param name="SeriesBreaks">As for <see cref="TempoLocalitySpecFile"/>: every value of each year gets that break's flag.</param>
/// <param name="Places">
/// Labels of the matrix's place dimension that are no county name, each with the place it stands for and a note saying
/// why (e.g. INS gives Bucharest and Ilfov together as "Mun. Bucuresti -incl. SAI": the development region).
/// </param>
/// <param name="Fixed">
/// Dimensions besides the category, places, years and unit, each read at one option (dimension label → option label; wave
/// 20b: SCL109B's "Forme de invatamant" at "Total"). Every matrix of the file must have each one.
/// </param>
/// <param name="PlaceFlags">As for <see cref="TempoLocalitySpecFile"/>: see <see cref="PlaceFlag"/>.</param>
/// <param name="SumMonths">The matrix gives months ("Luna ianuarie 2011", EXP101J): a year is the sum of its twelve, and an unfinished year is left out.</param>
/// <param name="Withheld">Values of the source that are visibly wrong: left out, reported and explained in a note.</param>
/// <param name="Unplaced">The label of values INS gives for no county (EXP101J's "Nespecificat"): in the national total only.</param>
public sealed record TempoCountySpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    int? FirstYear = null,
    IReadOnlyList<SeriesBreakSpecFile>? SeriesBreaks = null,
    IReadOnlyList<TempoCountyPlaceSpecFile>? Places = null,
    IReadOnlyDictionary<string, string>? Fixed = null,
    IReadOnlyList<PlaceFlagSpecFile>? PlaceFlags = null,
    bool SumMonths = false,
    TempoUnplacedSpecFile? Unplaced = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null,
    IReadOnlyList<TempoWithheldSpecFile>? Withheld = null);

/// <param name="Places">Places whose values are left out: the wrong one and the sums INS made with it.</param>
/// <param name="Note">Published in the dataset's notes: what was wrong and how it shows.</param>
/// <param name="Indicators">The indicators concerned; absent: every one of the file.</param>
public sealed record TempoWithheldSpecFile(IReadOnlyList<string> Places, int Year, LocalisedText Note, int? ToYear = null, IReadOnlyList<string>? Indicators = null);

/// <param name="Label">The label as the matrix writes it.</param>
/// <param name="Note">Published in the dataset's notes.</param>
public sealed record TempoUnplacedSpecFile(string Label, LocalisedText Note);

/// <param name="Label">The label as the matrix writes it.</param>
/// <param name="GeoId">The place its values are published for (a county or a development region).</param>
/// <param name="Note">Published in the dataset's notes.</param>
public sealed record TempoCountyPlaceSpecFile(string Label, string GeoId, LocalisedText Note);
