using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Drpciv;

/// <summary>
/// Passenger cars by age band and fuel, by county, from the summary sheets of DRPCIV's yearly Excel fleet workbooks
/// ("parc auto la 31.12.YYYY", 2012–2023, package <c>parc-auto-romania</c>). Each workbook has a national sheet ("TOTAL",
/// "TOTAL_FISIER_verificat", "Total") and one sheet per county (named by county code, the county's name in the first
/// row). Each sheet starts with one summary row per vehicle category (count, age bands, fuels), a "TOTAL" row, then make
/// and model detail, which is not read. Verified layouts: age bands 0-2 … &gt;20 years (written "0--2" from 2018), a
/// second set 0-4 … over 12 years from 2013, fuel columns diesel and petrol (in that order up to 2019, reversed from 2020,
/// which adds electric and hybrid columns), and the passenger-car row "AUTOTURISM" (national category, up to 2019) or
/// "Autoturisme (M1, M1G)" (EU category, from 2020).
/// </summary>
public sealed partial class PassengerCarsByAgeBuilder : IDatasetBuilder, IRomaniaSpecific
{
    /// <summary>The summary block is within the first rows of each sheet; the model detail below it is skipped.</summary>
    public const int SummaryRows = 80;

    private static readonly string[] AgeBands = ["0-2", "3-5", "6-10", "11-15", "16-20", ">20"];
    private static readonly string[] AgeBandsSince2013 = ["0-4", "5-8", "9-12", "PESTE 12"];

    public static readonly IndicatorDefinition Cars = new(
        "cars_summary_total", "Passenger cars (DRPCIV summary table)",
        "Passenger cars registered on 31 December in DRPCIV's yearly summary table: national category \"AUTOTURISM\" up to 2019, EU categories M1 and M1G from 2020 (a few thousand more cars nationally).",
        "vehicles", Aggregation.Sum, 0, []);

    public static IReadOnlyList<IndicatorDefinition> Ages { get; } =
    [
        Age("0_2", "0–2 years"), Age("3_5", "3–5 years"), Age("6_10", "6–10 years"), Age("11_15", "11–15 years"),
        Age("16_20", "16–20 years") with { Direction = IndicatorDirection.LowerIsBetter }, Age("over_20", "over 20 years") with { Direction = IndicatorDirection.LowerIsBetter },
    ];

    public static IReadOnlyList<IndicatorDefinition> AgesSince2013 { get; } =
        [Age("0_4", "0–4 years"), Age("5_8", "5–8 years"), Age("9_12", "9–12 years"), Age("over_12", "over 12 years") with { Direction = IndicatorDirection.LowerIsBetter }];

    public static readonly IndicatorDefinition Diesel = new(
        "cars_diesel", "Diesel passenger cars",
        "Passenger cars registered on 31 December whose fuel is diesel (\"Motorina\") in DRPCIV's summary table.",
        "vehicles", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Petrol = new(
        "cars_petrol", "Petrol passenger cars",
        "Passenger cars registered on 31 December whose fuel is petrol (\"Benzina\") in DRPCIV's summary table. Other fuels (LPG, electric, hybrid) are in neither column.",
        "vehicles", Aggregation.Sum, 0, []);

    public string DatasetId => "ro-passenger-cars-by-age";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Cars, .. Ages, .. AgesSince2013, Diesel, Petrol];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    private static IndicatorDefinition Age(string id, string label) => new(
        $"cars_age_{id}", $"Passenger cars aged {label}",
        $"Passenger cars registered on 31 December whose age (years since manufacture, DRPCIV's band) is {label}.",
        "vehicles", Aggregation.Sum, 0, []);

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(RegisteredVehiclesBuilder.Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);

        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        var periods = new HashSet<string>(StringComparer.Ordinal);
        foreach (var resource in package.Resources)
        {
            var isExcel = (resource.Format ?? "").StartsWith("XLS", StringComparison.OrdinalIgnoreCase) ||
                          resource.Url.EndsWith(".xls", StringComparison.OrdinalIgnoreCase) || resource.Url.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase);
            if (!isExcel || YearEndRegex().Match(resource.Name ?? "") is not { Success: true } date)
            {
                continue;
            }

            var period = date.Groups["year"].Value;
            if (!periods.Add(period))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one Excel fleet workbook for {period}; '{resource.Name}' skipped.", period);
                continue;
            }

            var file = await context.Raw.GetAsync(SourceRegistry.DrpcivVehicles.Id, resource.Url, ct);
            urls.Add(resource.Url);
            retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
            observations.AddRange(ReadWorkbook(XlsReader.ReadSheets(file.ReadAllBytes(), SummaryRows), period, context));
        }

        if (observations.Count == 0)
        {
            throw new InvalidDataException($"No Excel fleet workbook dated 31.12.YYYY read from {RegisteredVehiclesBuilder.Package}.");
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Passenger cars by age and fuel, by county",
            "Passenger cars registered on 31 December by age band (years since manufacture) and by fuel (diesel, petrol), for every county and the country, from the summary sheets of DRPCIV's yearly Excel fleet workbooks on data.gov.ro.",
            Categories.Transport, ["vehicles", "cars", "vehicle age", "diesel", "transport", "county"],
            [SourceRegistry.DrpcivVehicles.Id], TemporalResolution.Annual, "Yearly (fleet on 31 December)",
            DraftIndicators,
            urls, retrievedAt, package.MetadataModified,
            [
                "Values are DRPCIV's own summary rows (one per county sheet and the national sheet); the make and model detail below them is not read.",
                "Passenger cars are the national category \"AUTOTURISM\" up to 2019 and the EU categories M1 and M1G (\"Autoturisme (M1, M1G)\") from 2020; the CSV-based dataset “Registered vehicles by county” keeps the national category for every year, so the two differ slightly from 2020.",
                "Age bands 0–2 … over 20 years are in every workbook (2012–2023); bands 0–4 … over 12 years from 2013.",
                "Diesel and petrol are the workbook's two fuel columns; other fuels (LPG, electric, hybrid) are in neither. From 2020 the workbooks also give electric and hybrid cars, which “Registered vehicles by county” already publishes from DRPCIV's fuel files.",
                "The national value is the workbook's national sheet; it is checked against the sum of the counties, and each row's age bands against its count.",
                "The workbooks stop at 2023; later years are only in the CSV files (“Registered vehicles by county”), which have no age.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The passenger-car summary row of every sheet of one workbook (sheets as <see cref="XlsReader"/> returns them). Public for tests.</summary>
    public static List<Observation> ReadWorkbook(IReadOnlyList<Worksheet> sheets, string period, BuildContext context)
    {
        var country = context.Geography.CountryCode;
        var result = new List<Observation>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var sheet in sheets)
        {
            var place = SheetPlace(sheet);
            if (place is null)
            {
                context.Issues.Info("source.resource_skipped", $"Sheet '{sheet.Name}' has no place name in its first row; not read.", period);
                continue;
            }

            var isCountry = NameNormalizer.Key(place) == "TOTAL" || NameNormalizer.Key(sheet.Name).StartsWith("TOTAL", StringComparison.Ordinal);
            var geoId = isCountry ? country : ByCountyCode(context, place, sheet.Name, period) ?? CountySeries.MatchCounty(context, place, period);
            if (geoId is null)
            {
                continue;
            }

            if (!seen.Add(geoId))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"Sheet '{sheet.Name}' ('{place}') repeats {geoId}; skipped.", period);
                continue;
            }

            if (!YearOf(sheet).Contains(period, StringComparison.Ordinal))
            {
                context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"Sheet '{sheet.Name}' is not titled with {period}; read anyway.", period);
            }

            context.RowsRead++;
            result.AddRange(ReadSheet(sheet, geoId, period, context.Issues));
        }

        var counties = context.Geography.Matcher.Entities.Count(e => e.Level == GeoLevels.Nuts3);
        var found = seen.Count(id => id != country);
        if (found < counties)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"Only {found} of {counties} counties have a sheet.", period);
        }

        if (!seen.Contains(country))
        {
            context.Issues.Warning(IssueCodes.SourceSchemaChanged, "No national sheet; no national value.", period);
        }

        foreach (var indicator in new[] { Cars, Diesel, Petrol }.Concat(Ages).Concat(AgesSince2013))
        {
            CountySeries.CheckNationalTotal(result, indicator.Id, country, period, context.Issues);
        }

        return result;
    }

    /// <summary>The passenger-car summary row of one sheet as observations for <paramref name="geoId"/>. Public for tests.</summary>
    public static List<Observation> ReadSheet(Worksheet sheet, string geoId, string period, IssueLog issues)
    {
        var rows = sheet.Rows;
        var header = -1;
        for (var r = 0; r < rows.Count - 1 && header < 0; r++)
        {
            header = Array.FindIndex(rows[r], c => NameNormalizer.Key(c) == "NUMAR") >= 0 ? r : -1;
        }

        if (header < 0)
        {
            throw new InvalidDataException($"Fleet workbook {period}, sheet '{sheet.Name}': no header row with 'Numar'.");
        }

        var count = Array.FindIndex(rows[header], c => NameNormalizer.Key(c) == "NUMAR");
        var labels = rows[header + 1].Select(Label).ToArray();
        int Column(string label) => Array.IndexOf(labels, label);

        var carRow = rows.Skip(header + 2)
            .TakeWhile(row => !(row.Length > 0 && NameNormalizer.Key(row[0]).StartsWith("TOTAL", StringComparison.Ordinal)))
            .FirstOrDefault(row => row.Length > 0 && NameNormalizer.Key(row[0]).StartsWith("AUTOTURISM", StringComparison.Ordinal));
        if (carRow is null)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"Sheet '{sheet.Name}': no passenger-car summary row (\"AUTOTURISM…\") before the TOTAL row; no values.", period);
            return [];
        }

        var result = new List<Observation>();
        double? Value(IndicatorDefinition indicator, int column)
        {
            if (column < 0)
            {
                return null;
            }

            var cell = column < carRow.Length ? carRow[column].Trim() : "";
            if (!Numbers.TryParseFinite(cell, out var value) || value < 0 || value != Math.Floor(value))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"Sheet '{sheet.Name}': invalid {indicator.Id} '{cell}'.", period);
                return null;
            }

            result.Add(new Observation(indicator.Id, geoId, period, value));
            return value;
        }

        var total = Value(Cars, count);
        Value(Diesel, Column("MOTORINA"));
        Value(Petrol, Column("BENZINA"));
        foreach (var (bands, indicators, required) in new[] { (AgeBands, Ages, true), (AgeBandsSince2013, AgesSince2013, false) })
        {
            var columns = bands.Select(Column).ToArray();
            if (columns.All(c => c < 0) && !required)
            {
                continue;
            }

            if (columns.Any(c => c < 0))
            {
                issues.Warning(IssueCodes.SourceSchemaChanged, $"Sheet '{sheet.Name}': age bands {string.Join(", ", bands.Where((_, i) => columns[i] < 0))} not found.", period);
            }

            var values = indicators.Select((indicator, i) => Value(indicator, columns[i])).ToList();
            var sum = values.Sum(v => v ?? 0);
            if (total is { } t && values.All(v => v is not null) && Math.Abs(sum - t) > 0.5)
            {
                issues.Info(IssueCodes.ValueOutOfRange, $"{geoId}: age bands {bands[0]} … {bands[^1]} add up to {sum:N0}, not the published {t:N0} (published as given).", period);
            }
        }

        return result;
    }

    /// <summary>
    /// The 2022 workbook titles some county sheets with the county's numeric code ("40" for Bucharest, "18" for Gorj) instead
    /// of its name: matched against the geography's county codes and reported.
    /// </summary>
    private static string? ByCountyCode(BuildContext context, string place, string sheetName, string period)
    {
        if (place.Length is 0 or > 2 || !place.All(char.IsAsciiDigit))
        {
            return null;
        }

        var county = context.Geography.Matcher.ByCode(GeoCodeSchemes.CountyCode, place, GeoLevels.Nuts3) is [var byCode, ..] ? byCode : null;
        if (county is not null)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"Sheet '{sheetName}' is titled '{place}' instead of a county name; matched to {county.Name} by county code.", period);
        }

        return county?.Id;
    }

    /// <summary>The place a sheet is about: the last text cell of its first row ("BUCURESTI", "ALBA", "TOTAL").</summary>
    public static string? SheetPlace(Worksheet sheet) =>
        sheet.Rows.Count == 0 ? null : sheet.Rows[0].Skip(1).LastOrDefault(c => !string.IsNullOrWhiteSpace(c))?.Trim();

    /// <summary>"0--2" → "0-2", "peste 12" → "PESTE 12", "Motorina" → "MOTORINA".</summary>
    private static string Label(string cell) => cell.Trim().Replace("--", "-", StringComparison.Ordinal).ToUpperInvariant();

    private static string YearOf(Worksheet sheet) =>
        sheet.Rows.Take(4).SelectMany(r => r).FirstOrDefault(c => c.Contains("PARC AUTO", StringComparison.OrdinalIgnoreCase)) ?? "";

    [GeneratedRegex(@"31\.12\.(?<year>(19|20)\d{2})")]
    private static partial Regex YearEndRegex();
}
