using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ms;

/// <summary>
/// Health units and hospital beds by county in 1970, 1980, 1989, 1990 and 1995–2014, from the Ministry of Health's
/// yearbook tables 103–110 on data.gov.ro (package <c>resurse-unitatipaturi</c>, one .xls sheet "tab103-110", compiled
/// from INS and CNSISP-INSP). Verified layout: each table starts with a row "1NN. TITLE", a header row "crt. | | 1970 |
/// … | 2014 | crt.", a "TOTAL" row and one numbered row per county ("M.Bucureşti", "Caraş-Sev."), and ends with a
/// "Sursa:" row and footnotes. Signs as in INS's Romanian Statistical Yearbook ("Simboluri folosite", see
/// <see cref="Signs"/>): "..." / "…" = data not available (Ilfov up to 1996; crèches in 2014), "-" = not applicable
/// (three counties' crèches in 1970). Neither is a value: the year gets none for that place, and the build report lists it.
/// </summary>
public sealed class HealthUnitsHistoryBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Package = "resurse-unitatipaturi";

    /// <summary>Table number → indicator. Counts sum; the published beds per 1,000 inhabitants does not.</summary>
    public static IReadOnlyList<(string Table, IndicatorDefinition Indicator)> Tables { get; } =
    [
        ("103", Count("public_hospitals", "Hospitals (public sector)", "Public-sector hospitals, territorial and enterprise hospitals included (table 103).", "units")),
        ("104", Count("public_polyclinics", "Polyclinics (public sector)", "Public-sector polyclinics (table 104).", "units")),
        ("105", Count("territorial_dispensaries", "Territorial medical dispensaries", "Territorial medical dispensaries (table 105).", "units")),
        ("106", Count("enterprise_dispensaries", "Enterprise medical dispensaries", "Medical dispensaries of enterprises (table 106).", "units")),
        ("107", Count("public_creches", "Crèches (public sector)", "Public-sector crèches (table 107). INS did not collect 2014.", "units")),
        ("108", Count("pharmacies", "Pharmacies", "Pharmacies (table 108): state pharmacies up to 1992; public and private 1993–1996; public, private and mixed from 1997; mixed no longer reported from 2004.", "units")),
        ("109", Count("public_hospital_beds", "Hospital beds (public sector)", "Beds in public-sector hospitals, health centres with hospital beds included (table 109).", "beds")),
        ("110", new IndicatorDefinition(
            "hospital_beds_per_1000_published", "Hospital beds per 1,000 inhabitants (as published)",
            "Hospital beds per 1,000 inhabitants as the yearbook publishes them (table 110). The source says it used the resident population on 1 July for 2012–2014 and does not say which population it used for earlier years.",
            "per 1,000 inhabitants", Aggregation.None, 1, [])),
    ];

    /// <summary>
    /// The conventional signs of the yearbook's cells, as INS's Romanian Statistical Yearbook defines them ("SIMBOLURI
    /// FOLOSITE / SYMBOLS USED", e.g. the 2018 edition and the 2015 time series): "-" = "nu este cazul" (data not
    /// applicable), "..." = "lipsă date" (data not available). The yearbook's tables give INS as their source and carry no
    /// legend of their own. Neither sign is a number, so neither becomes a value (not even 0).
    /// </summary>
    public static IReadOnlyDictionary<string, string> Signs { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["-"] = "\"-\" (not applicable)",
        ["..."] = "\"...\" (data not available)",
        ["…"] = "\"...\" (data not available)",
        [""] = "a blank cell",
    };

    public string DatasetId => "ro-health-units-history";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => Tables.Select(t => t.Indicator).ToList();

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    /// <summary>
    /// A count. The yearbook gives only totals per county, so counts of units say so (ADR-0084); pharmacies name
    /// OpenStreetMap's list of pharmacies, the same kind of thing (shown as OpenStreetMap's, with its own count). Beds
    /// are no list of things.
    /// </summary>
    private static IndicatorDefinition Count(string id, string name, string description, string unit) =>
        new(id, name, description, unit, Aggregation.Sum, 0, [],
            Listing: unit == "beds" ? null : new IndicatorListing(id == "pharmacies" ? new RelatedItems("ro-osm-pharmacies", "pharmacies") : null));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);

        var resource = package.Resources.FirstOrDefault(r => NameNormalizer.Key(r.Name).StartsWith("NUMAR UNITATI SANITARE PE JUDETE", StringComparison.Ordinal))
            ?? throw new InvalidDataException($"No resource 'NUMĂR UNITATI SANITARE PE JUDEŢE…' in {Package}.");
        var skipped = package.Resources.Where(r => r != resource).Select(r => r.Name?.Trim()).ToList();
        context.Issues.Info("source.resource_skipped", $"{skipped.Count} other resources of {Package} are national tables; not read: {string.Join("; ", skipped)}");

        var file = await context.Raw.GetAsync(SourceRegistry.MsHospitalsOgl.Id, resource.Url, ct);
        var sheets = XlsReader.ReadSheets(file.ReadAllBytes());
        var observations = ParseSheet(sheets[0].Rows, context);

        var draft = new DatasetDraft(
            DatasetId,
            "Health units and hospital beds by county, 1970–2014 (Ministry of Health yearbook)",
            "Public-sector hospitals, hospital beds, polyclinics, dispensaries, crèches and pharmacies by county in 1970, 1980, 1989, 1990 and every year 1995–2014, with the hospital beds per 1,000 inhabitants the yearbook publishes. From the Ministry of Health's yearbook tables 103–110 on data.gov.ro.",
            Categories.Health, ["health", "hospitals", "hospital beds", "pharmacies", "history", "county"],
            [SourceRegistry.MsHospitalsOgl.Id], TemporalResolution.Annual, "Not updated (yearbook tables up to 2014)",
            DraftIndicators,
            [resource.Url], file.RetrievedAt, package.MetadataModified,
            [
                "The tables say their source is the National Institute of Statistics (INS) and CNSISP-INSP (the crèches table: INS only).",
                "Hospitals and beds here are the whole public sector (territorial and enterprise hospitals; beds of health centres with hospital beds included), so they are higher than the Ministry of Health's own table (dataset “Hospitals and hospital beds by county (Ministry of Health)”): 366 against 329 hospitals in 2014.",
                "Years 1970, 1980, 1989 and 1990, then every year 1995–2014. Ilfov has no value before 1997 (\"...\" in the source) and crèches have none for 2014 (INS stopped collecting them).",
                "Signs are read as INS's Romanian Statistical Yearbook defines them (\"Simboluri folosite\"): \"...\" = data not available, \"-\" = not applicable (crèches of Ialomița, Sălaj and Tulcea in 1970). Neither becomes a value, not even 0; every such cell is listed in the update report.",
                "The national value is the table's TOTAL row; for counts it is checked against the sum of the counties.",
                "Beds per 1,000 inhabitants are published as the yearbook gives them; Clar does not recompute them (its population series start in 2014).",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>All tables of the sheet (rows as <see cref="XlsReader"/> returns them). Public for tests.</summary>
    public static List<Observation> ParseSheet(IReadOnlyList<string[]> rows, BuildContext context)
    {
        var result = new List<Observation>();
        foreach (var (table, indicator) in Tables)
        {
            var title = FindRow(rows, 0, row => row.Length > 0 && row[0].TrimStart().StartsWith(table + ".", StringComparison.Ordinal));
            if (title < 0)
            {
                context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"Table {table} ({indicator.Id}) not found; no values.");
                continue;
            }

            result.AddRange(ParseTable(rows, title, indicator, context));
        }

        return result;
    }

    private static List<Observation> ParseTable(IReadOnlyList<string[]> rows, int title, IndicatorDefinition indicator, BuildContext context)
    {
        var header = FindRow(rows, title, row => row.Length > 0 && NameNormalizer.Key(row[0]) == "CRT");
        if (header < 0)
        {
            throw new InvalidDataException($"Yearbook table for {indicator.Id}: no header row 'crt.' with the years.");
        }

        // Year columns run from the third cell to the first cell that is not a year (the closing "crt.").
        var years = new List<(int Column, string Year)>();
        for (var c = 2; c < rows[header].Length && IsYear(rows[header][c].Trim()); c++)
        {
            years.Add((c, rows[header][c].Trim()));
        }

        var country = context.Geography.CountryCode;
        var result = new List<Observation>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var missing = new SortedDictionary<string, List<string>>(StringComparer.Ordinal);
        for (var r = header + 1; r < rows.Count; r++)
        {
            var row = rows[r];
            var first = row.Length > 0 ? row[0].Trim() : "";
            if (first.StartsWith("Sursa", StringComparison.OrdinalIgnoreCase) || (NameNormalizer.Key(first).Length > 0 && !int.TryParse(first, NumberStyles.None, CultureInfo.InvariantCulture, out _)))
            {
                break;
            }

            var name = row.Length > 1 ? row[1].Trim() : "";
            if (name.Length == 0)
            {
                continue;
            }

            context.RowsRead++;
            var geoId = NameNormalizer.Key(name) == "TOTAL" ? country : CountySeries.MatchCounty(context, name, indicator.Id);
            if (geoId is null)
            {
                continue;
            }

            if (!seen.Add(geoId))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"{indicator.Id}: duplicate row for {geoId} ('{name}').");
                continue;
            }

            foreach (var (column, year) in years)
            {
                var cell = column < row.Length ? row[column].Trim() : "";
                // A conventional sign is not a number: no value (never 0), reported by sign with the legend's meaning.
                if (Signs.TryGetValue(cell, out var sign))
                {
                    (missing.TryGetValue(sign, out var places) ? places : missing[sign] = []).Add($"{geoId} {year}");
                    continue;
                }

                if (!Numbers.TryParseFinite(cell, out var value) || value < 0)
                {
                    context.Issues.Warning(IssueCodes.ValueInvalid, $"{indicator.Id}: invalid value '{cell}' for {geoId}.", year);
                    continue;
                }

                result.Add(new Observation(indicator.Id, geoId, year, value));
            }
        }

        foreach (var (sign, places) in missing)
        {
            context.Issues.Info(IssueCodes.SourceMissingResource, $"{indicator.Id}: no value where the source has {sign}, {places.Count} place-years: {string.Join(", ", places.Take(12))}{(places.Count > 12 ? ", …" : "")}.");
        }

        var counties = context.Geography.Matcher.Entities.Count(e => e.Level == GeoLevels.Nuts3);
        if (seen.Count(id => id != country) < counties || !seen.Contains(country))
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"{indicator.Id}: {seen.Count(id => id != country)} of {counties} counties{(seen.Contains(country) ? "" : " and no TOTAL row")}.");
        }

        if (indicator.Aggregation == Aggregation.Sum)
        {
            foreach (var (_, year) in years)
            {
                CountySeries.CheckNationalTotal(result, indicator.Id, country, year, context.Issues);
            }
        }

        return result;
    }

    private static bool IsYear(string text) =>
        text.Length == 4 && int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var year) && year is >= 1900 and <= 2100;

    private static int FindRow(IReadOnlyList<string[]> rows, int from, Func<string[], bool> predicate)
    {
        for (var r = from; r < rows.Count; r++)
        {
            if (predicate(rows[r]))
            {
                return r;
            }
        }

        return -1;
    }
}
