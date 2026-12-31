using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

public class TempoLocalityTests
{
    // Row layout and labels as returned by the TEMPO pivot for LOC104B (verified 2026-12-02). The county totals are set to
    // fit the two-UAT test geography, not INS's real Alba totals.
    private const string Header = "Surse de finantare, Judete, Localitati , Ani, UM: Numar, Valoare\n";
    private static readonly string[] Listed = ["1017 MUNICIPIUL ALBA IULIA", "1213 MUNICIPIUL AIUD"];
    private static readonly Dictionary<string, string> Indicators = new() { ["Total"] = "dwellings_completed" };

    private static TempoLocalityBuilder.CountyResult Read(string body, IReadOnlyList<string>? listed = null) =>
        TempoLocalityBuilder.ReadCounty(TempoTable.Parse(Header + body, 6).Rows, listed ?? Listed, Indicators, TestGeography.Create(), "LOC104B Alba");

    [Fact]
    public void A_share_is_not_compared_with_the_county_total_and_gets_no_zero()
    {
        var rows = TempoTable.Parse(Header + """
            Total, Alba, TOTAL, Anul 2024, Numar, 1.2
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 0.6
            """, 6).Rows;

        var result = TempoLocalityBuilder.ReadCounty(rows, Listed, Indicators, TestGeography.Create(), "SOM101F Alba", shares: new HashSet<string> { "dwellings_completed" });

        Assert.Empty(result.Problems);
        Assert.Equal(0, result.ZerosWritten);
        Assert.DoesNotContain(result.Observations, o => o.GeoId == "RO_1213");
        Assert.Contains(result.Observations, o => o is { GeoId: "RO121", Value: 1.2 });
    }

    [Fact]
    public void Writes_zero_for_a_listed_locality_without_a_row_when_the_county_total_matches()
    {
        var result = Read("""
            Total, Alba, TOTAL, Anul 2024, Numar, 243
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 243
            """);

        Assert.Equal("RO121", result.CountyId);
        Assert.Equal(1, result.ZerosWritten);
        Assert.Empty(result.Problems);
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_1213", Period: "2024", Value: 0 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_1017", Value: 243 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO121", Value: 243 });
    }

    [Fact]
    public void Leaves_a_locality_without_a_value_when_the_county_total_does_not_match()
    {
        var result = Read("""
            Total, Alba, TOTAL, Anul 2024, Numar, 300
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 243
            """);

        Assert.Equal(0, result.ZerosWritten);
        Assert.DoesNotContain(result.Observations, o => o.GeoId == "RO_1213");
        Assert.Contains(result.Problems, p => p.Code == IssueCodes.ValueInvalid);
    }

    [Fact]
    public void Reports_a_listed_locality_with_no_uat_and_skips_years_before_the_first()
    {
        var result = Read("""
            Total, Alba, TOTAL, Anul 2014, Numar, 100
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2014, Numar, 100
            Total, Alba, TOTAL, Anul 2024, Numar, 10
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 10
            """, [.. Listed, "99999 COMUNA INEXISTENTA"]);

        // Listed but with no values: recorded, not a warning.
        Assert.Contains(result.Problems, p => p is { Code: IssueCodes.GeoUnmatched, Warning: false } && p.Message.Contains("99999", StringComparison.Ordinal));
        Assert.DoesNotContain(result.Observations, o => o.Period == "2014");
        Assert.Equal(3, result.Observations.Count); // county, Alba Iulia, Aiud = 0
    }

    [Fact]
    public void Warns_about_a_locality_with_values_that_is_no_uat_and_keeps_it_in_the_county_check()
    {
        var result = Read("""
            Total, Alba, TOTAL, Anul 2024, Numar, 15
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 10
            Total, Alba, 99999 COMUNA INEXISTENTA, Anul 2024, Numar, 5
            """, [.. Listed, "99999 COMUNA INEXISTENTA"]);

        Assert.Contains(result.Problems, p => p is { Code: IssueCodes.GeoUnmatched, Warning: true });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_1213", Value: 0 }); // 10 + 5 = 15: the total matches
    }

    [Fact]
    public void Adds_up_a_dimension_without_a_total_per_category_county_locality_and_year()
    {
        // SAN104B pivot rows for Alba, 2024 (verified 2026-12-02): doctors by form of ownership, which has no Total option.
        var rows = TempoTable.Parse("""
            Categorii de cadre medico-sanitare, Forme de proprietate, Judete, Localitati , Ani, UM: Numar persoane, Valoare
            Medici, Proprietate publica, Alba, TOTAL, Anul 2024, Numar persoane, 498
            Medici, Proprietate publica, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 222
            Medici, Proprietate publica, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 64
            Medici, Proprietate publica, Alba, 4366 GALDA DE JOS, Anul 2024, Numar persoane, 1
            Medici, Proprietate privata, Alba, TOTAL, Anul 2024, Numar persoane, 220
            Medici, Proprietate privata, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 57
            Medici, Proprietate privata, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 17
            Medici, Proprietate privata, Alba, 2130 ALBAC, Anul 2024, Numar persoane, 2
            Medici, Proprietate privata, Alba, 4366 GALDA DE JOS, Anul 2024, Numar persoane, 3
            """, 7).Rows;

        var canonical = TempoLocalityBuilder.Canonical(rows, prefixColumns: 2, hasCategory: true);

        Assert.All(canonical, r => Assert.Equal(6, r.Length));
        Assert.Equal(["Medici", "Alba", "TOTAL", "Anul 2024", "Numar persoane", "718"], canonical[0]);
        Assert.Equal("279", canonical.Single(r => r[2] == "1017 MUNICIPIUL ALBA IULIA")[^1]);
        Assert.Equal("81", canonical.Single(r => r[2] == "1213 MUNICIPIUL AIUD")[^1]);
        Assert.Equal("4", canonical.Single(r => r[2] == "4366 GALDA DE JOS")[^1]);
        Assert.Equal("2", canonical.Single(r => r[2] == "2130 ALBAC")[^1]); // private only: the public 0 is left out by TEMPO
    }

    [Fact]
    public void Passes_on_an_invalid_part_so_the_sum_is_reported_not_published()
    {
        var rows = TempoTable.Parse("""
            Categorii, Forme de proprietate, Judete, Localitati , Ani, UM: Numar persoane, Valoare
            Medici, Proprietate publica, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 222
            Medici, Proprietate privata, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, :
            """, 7).Rows;

        Assert.Equal(":", TempoLocalityBuilder.Canonical(rows, 2, true).Single()[^1]);
    }

    [Fact]
    public void Reads_a_matrix_without_a_category_dimension()
    {
        // POP201D (live births by county and locality) rows for Alba, 2024 (verified 2026-12-02); the TOTAL row is set to
        // fit the two-UAT test geography (INS's Alba total is 2456).
        var rows = TempoTable.Parse("""
            Judete, Localitati , Ani, UM: Numar persoane, Valoare
            Alba, TOTAL, Anul 2024, Numar persoane, 610
            Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 467
            Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 143
            """, 5).Rows;

        var result = TempoLocalityBuilder.ReadCounty(
            TempoLocalityBuilder.Canonical(rows, prefixColumns: 0, hasCategory: false), Listed,
            new Dictionary<string, string> { [""] = "live_births" }, TestGeography.Create(), "POP201D Alba");

        Assert.Empty(result.Problems);
        Assert.Contains(result.Observations, o => o is { IndicatorId: "live_births", GeoId: "RO_1017", Period: "2024", Value: 467 });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "live_births", GeoId: "RO_1213", Value: 143 });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "live_births", GeoId: "RO121", Value: 610 });
    }

    [Fact]
    public void Sends_a_selection_that_fits_as_one_unchanged_query()
    {
        // SAN104B for the largest county (114 localities + TOTAL): 5 categories × 3 forms × 115 × 11 years = 18,975 cells,
        // the largest query that worked before chunking; it must keep its exact selection (and so its raw-cache key).
        IReadOnlyList<IReadOnlyList<int>> prefix = [[1, 2, 3, 4, 5], [10, 11, 12]];
        int[] years = [.. Enumerable.Range(2015, 11)];

        var chunk = Assert.Single(TempoLocalityBuilder.Chunks(prefix, hasCategory: true, places: 115, years));

        Assert.Equal(prefix, chunk.Prefix);
        Assert.Equal(years, chunk.Years);
    }

    [Fact]
    public void Splits_a_large_selection_by_category_then_by_year_and_covers_every_cell_once()
    {
        // SAN101B for the largest county: 36 categories × 3 forms × 115 × 31 years (1995–2025).
        IReadOnlyList<IReadOnlyList<int>> prefix = [[.. Enumerable.Range(1, 36)], [10, 11, 12]];
        int[] years = [.. Enumerable.Range(1995, 31)];

        var chunks = TempoLocalityBuilder.Chunks(prefix, hasCategory: true, places: 115, years).ToList();

        Assert.All(chunks, c => Assert.True(c.Prefix[0].Count * 3 * 115 * c.Years.Count <= TempoLocalityBuilder.MaxCells));
        Assert.All(chunks, c => Assert.Equal([10, 11, 12], c.Prefix[1]));
        var cells = chunks.SelectMany(c => c.Prefix[0].SelectMany(cat => c.Years.Select(y => (cat, y)))).ToList();
        Assert.Equal(36 * 31, cells.Count);
        Assert.Equal(cells.Count, cells.Distinct().Count());

        // Without a category (GOS106B, 1990–2025, 103 places) everything fits in one query.
        Assert.Single(TempoLocalityBuilder.Chunks([], hasCategory: false, places: 103, [.. Enumerable.Range(1990, 36)]));
    }

    [Fact]
    public void Before_2015_writes_a_zero_only_from_the_first_year_the_locality_has_a_row()
    {
        // A UAT created later has no rows for the years before it existed: no 0 for those years, even when the county
        // total matches. Rows shaped like the GOS110A pivot (no category); totals set to fit the two-UAT test geography.
        var rows = TempoTable.Parse("""
            Judete, Localitati , Ani, UM: Km, Valoare
            Alba, TOTAL, Anul 1995, Kilometri, 100
            Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 1995, Kilometri, 100
            Alba, TOTAL, Anul 2000, Kilometri, 120
            Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2000, Kilometri, 110
            Alba, 1213 MUNICIPIUL AIUD, Anul 2000, Kilometri, 10
            Alba, TOTAL, Anul 2005, Kilometri, 130
            Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2005, Kilometri, 130
            Alba, TOTAL, Anul 2016, Kilometri, 140
            Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2016, Kilometri, 140
            """, 5).Rows;

        var result = TempoLocalityBuilder.ReadCounty(
            TempoLocalityBuilder.Canonical(rows, prefixColumns: 0, hasCategory: false), Listed,
            new Dictionary<string, string> { [""] = "sewer_network_km" }, TestGeography.Create(), "GOS110A Alba", fromYear: 1990);

        Assert.DoesNotContain(result.Observations, o => o is { GeoId: "RO_1213", Period: "1995" });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_1213", Period: "2005", Value: 0 }); // after its first row
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_1213", Period: "2016", Value: 0 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO121", Period: "1995", Value: 100 });
        Assert.Equal(2, result.ZerosWritten);
    }

    private static readonly string[] Bucharest = ["179132 MUNICIPIUL BUCURESTI"];

    [Fact]
    public void Reads_kilometres_with_decimals_from_a_matrix_without_a_category()
    {
        // GOS106B pivot rows for Bucharest (real, fetched 2026-12-03): one locality, so INS's TOTAL equals it.
        var rows = TempoTable.Parse("""
            Judete, Localitati , Ani, UM: Km, Valoare
            Municipiul Bucuresti, TOTAL, Anul 1990, Kilometri, 2065.8
            Municipiul Bucuresti, TOTAL, Anul 2015, Kilometri, 2800.2
            Municipiul Bucuresti, TOTAL, Anul 2025, Kilometri, 2544.5
            Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 1990, Kilometri, 2065.8
            Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2015, Kilometri, 2800.2
            Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2025, Kilometri, 2544.5
            """, 5).Rows;

        var result = TempoLocalityBuilder.ReadCounty(
            TempoLocalityBuilder.Canonical(rows, prefixColumns: 0, hasCategory: false), Bucharest,
            new Dictionary<string, string> { [""] = "water_network_km" }, TestGeography.Create(), "GOS106B Bucuresti", fromYear: 1990);

        Assert.Empty(result.Problems);
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_179132", Period: "1990", Value: 2065.8 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO321", Period: "2015", Value: 2800.2 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_179132", Period: "2025", Value: 2544.5 });
    }

    [Fact]
    public void Matches_a_category_whose_comma_the_pivot_wrote_as_a_space_and_adds_up_the_ownership_forms()
    {
        // SAN102C pivot rows for Bucharest, 2024 (real, fetched 2026-12-03). The metadata label is "In spitale, inclusiv …";
        // the pivot writes "In spitale  inclusiv …" (comma → space), so an exact match would lose every hospital bed.
        var rows = TempoTable.Parse("""
            Categorii de unitati sanitare , Forme de proprietate, Judete, Localitati , Ani, UM: Numar, Valoare
            In spitale  inclusiv in centre de sanatate cu paturi de spital - paturi pentru internare continua, Proprietate publica, Municipiul Bucuresti, TOTAL, Anul 2024, Numar, 20322
            In spitale  inclusiv in centre de sanatate cu paturi de spital - paturi pentru internare continua, Proprietate publica, Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2024, Numar, 20322
            In spitale  inclusiv in centre de sanatate cu paturi de spital - paturi pentru internare continua, Proprietate privata, Municipiul Bucuresti, TOTAL, Anul 2024, Numar, 2606
            In spitale  inclusiv in centre de sanatate cu paturi de spital - paturi pentru internare continua, Proprietate privata, Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2024, Numar, 2606
            In spitale  inclusiv in centre de sanatate cu paturi de spital - paturi pentru cazuri de zi, Proprietate publica, Municipiul Bucuresti, TOTAL, Anul 2024, Numar, 1076
            In spitale  inclusiv in centre de sanatate cu paturi de spital - paturi pentru cazuri de zi, Proprietate publica, Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2024, Numar, 1076
            In spitale  inclusiv in centre de sanatate cu paturi de spital - paturi pentru cazuri de zi, Proprietate privata, Municipiul Bucuresti, TOTAL, Anul 2024, Numar, 441
            In spitale  inclusiv in centre de sanatate cu paturi de spital - paturi pentru cazuri de zi, Proprietate privata, Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2024, Numar, 441
            """, 7).Rows;
        var indicators = DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-hospital-beds-uat").Indicators
            .Take(2).ToDictionary(i => i.Option!, i => i.Definition.Id);

        var result = TempoLocalityBuilder.ReadCounty(
            TempoLocalityBuilder.Canonical(rows, prefixColumns: 2, hasCategory: true), Bucharest, indicators, TestGeography.Create(), "SAN102C Bucuresti", fromYear: 1990);

        Assert.Empty(result.Problems);
        Assert.Contains(result.Observations, o => o is { IndicatorId: "hospital_beds", GeoId: "RO_179132", Period: "2024", Value: 22928 });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "hospital_beds", GeoId: "RO321", Value: 22928 });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "hospital_day_beds", GeoId: "RO_179132", Value: 1517 });
    }

    [Fact]
    public void Adds_up_the_three_ownership_forms_of_SAN101B()
    {
        // SAN101B pivot rows for Bucharest, pharmacies in 2000 (real, fetched 2026-12-03): public, mixed and private.
        var rows = TempoTable.Parse("""
            Categorii de unitati sanitare, Forme de proprietate, Judete, Localitati , Ani, UM: Numar, Valoare
            Farmacii, Proprietate publica, Municipiul Bucuresti, TOTAL, Anul 2000, Numar, 52
            Farmacii, Proprietate publica, Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2000, Numar, 52
            Farmacii, Proprietate mixta, Municipiul Bucuresti, TOTAL, Anul 2000, Numar, 34
            Farmacii, Proprietate mixta, Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2000, Numar, 34
            Farmacii, Proprietate privata, Municipiul Bucuresti, TOTAL, Anul 2000, Numar, 400
            Farmacii, Proprietate privata, Municipiul Bucuresti, 179132 MUNICIPIUL BUCURESTI, Anul 2000, Numar, 400
            """, 7).Rows;

        var result = TempoLocalityBuilder.ReadCounty(
            TempoLocalityBuilder.Canonical(rows, prefixColumns: 2, hasCategory: true), Bucharest,
            new Dictionary<string, string> { ["Farmacii"] = "pharmacies" }, TestGeography.Create(), "SAN101B Bucuresti", fromYear: 1995);

        Assert.Empty(result.Problems);
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_179132", Period: "2000", Value: 486 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO321", Period: "2000", Value: 486 });
    }

    [Fact]
    public void Every_health_unit_and_bed_category_of_the_matrices_is_published()
    {
        Assert.Equal(36, DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-health-units-uat").Indicators.Count);
        Assert.Equal(17, DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-hospital-beds-uat").Indicators.Count);
        Assert.Equal(1995, DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-health-units-uat").FirstYear);
        Assert.Null(DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-medical-staff-uat").FirstYear); // existing specs keep 2015
    }

    [Fact]
    public void School_population_reaches_back_to_1992_and_the_dwelling_stock_flags_its_four_census_breaks()
    {
        Assert.Equal(1992, DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-school-population").FirstYear);
        var dwellings = DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-dwelling-stock");
        Assert.Equal(1990, dwellings.FirstYear);
        var breaks = Assert.IsType<IReadOnlyList<SeriesBreak>>(dwellings.SeriesBreaks, exactMatch: false);
        Assert.Equal([1991, 2001, 2011, 2021], breaks.Select(b => b.Year));
        Assert.Single(breaks.Select(b => (b.Code, b.Label)).Distinct());
        Assert.Null(DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-school-population").SeriesBreaks);

        var observations = new List<Locatrix.Domain.Observations.Observation>
        {
            new("dwellings_stock", "RO", "2020", 9_156_311),
            new("dwellings_stock", "RO", "2021", 9_930_134),
            new("dwellings_stock", "RO_1017", "2021", 33_000),
            new("dwellings_stock", "RO", "2022", 9_998_666),
            new("dwellings_stock", "RO", "2011", 8_722_398),
        };
        var flagged = breaks.Aggregate(observations, (list, b) => TempoLocalityBuilder.FlagSeriesBreak(list, b));

        var code = breaks[0].Code;
        Assert.Equal(
            [("RO", "2020", null), ("RO", "2021", code), ("RO_1017", "2021", code), ("RO", "2022", null), ("RO", "2011", code)],
            flagged.Select(o => (o.GeoId, o.Period, o.Flag)));
        Assert.Equal([9_156_311.0, 9_930_134, 33_000, 9_998_666, 8_722_398], flagged.Select(o => o.Value));
    }

    [Fact]
    public void In_a_towns_only_matrix_a_listed_uat_that_is_no_town_gets_no_zero()
    {
        var test = TestGeography.Create();
        var geography = new GeographyReference("RO", "TEST", "test://siruta",
            [.. test.Entities.Select(e => e.Id switch { "RO_1017" => e with { Urban = true }, "RO_1213" => e with { Urban = false }, _ => e })],
            new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        var rows = TempoTable.Parse("""
            Judete, Municipii si orase, Ani, UM: Km, Valoare
            Alba, TOTAL, Anul 2024, Kilometri, 370
            Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Kilometri, 370
            """, 5).Rows;

        var towns = TempoLocalityBuilder.ReadCounty(
            TempoLocalityBuilder.Canonical(rows, 0, hasCategory: false), Listed, new Dictionary<string, string> { [""] = "streets_km" }, geography, "GOS104A Alba",
            townsOnly: true);
        Assert.Equal(0, towns.ZerosWritten);
        Assert.DoesNotContain(towns.Observations, o => o.GeoId == "RO_1213");
        Assert.Contains(towns.Problems, p => p is { Code: "value.not_a_town", Warning: false } && p.Message.Contains("RO_1213", StringComparison.Ordinal));

        var any = TempoLocalityBuilder.ReadCounty(
            TempoLocalityBuilder.Canonical(rows, 0, hasCategory: false), Listed, new Dictionary<string, string> { [""] = "streets_km" }, geography, "GOS104A Alba");
        Assert.Contains(any.Observations, o => o is { GeoId: "RO_1213", Value: 0 });
    }

    [Fact]
    public void Reads_the_towns_only_locality_dimension_and_rejects_an_unknown_one()
    {
        static TempoMatrix Matrix(string localityLabel) => new("GOS104A", "27-08-2026",
        [
            new(1, "Judete", [new("TOTAL", 112, null), new("Alba", 3064, null)]),
            new(2, localityLabel, [new("TOTAL", 112, 112), new("1017 MUNICIPIUL ALBA IULIA", 113, 3064)]),
            new(3, "Ani", [new("Anul 2025", 4000, null)]),
            new(4, "UM: Km", [new("Kilometri", 9000, null)]),
        ], new TempoDetails(4, 0, 0));

        Assert.True(TempoLocalityBuilder.Layout.Of("GOS104A", Matrix("Municipii si orase"), false, []).TownsOnly);
        Assert.False(TempoLocalityBuilder.Layout.Of("GOS104A", Matrix("Localitati "), false, []).TownsOnly);
        var problem = Assert.Throws<InvalidDataException>(() => TempoLocalityBuilder.Layout.Of("GOS104A", Matrix("Comune"), false, []));
        Assert.Contains("dimension 2 is 'Comune'", problem.Message, StringComparison.Ordinal);
    }

    // SOM101E's period dimension (TEMPO metadata, 2026-12-04): "Anul 2010", then "Luna ianuarie 2010" … "Luna decembrie
    // 2010", "Anul 2011", … up to "Luna septembrie 2026"; its notes say "Datele de an sunt cele de la luna decembrie".
    private static readonly TempoDimension Som101ePeriods = new(4, "Perioade",
    [
        new("Anul 2010", 4627, null), new("Luna ianuarie 2010", 4634, null), new("Luna decembrie 2010", 4645, null),
        new("Anul 2011", 4628, null), new("Luna ianuarie 2011", 4646, null), new("Luna septembrie 2026", 9999, null),
    ]);

    [Fact]
    public void A_year_option_reads_only_the_yearly_options_of_a_period_dimension_with_months()
    {
        var years = TempoLocalityBuilder.YearOptions("SOM101E", Som101ePeriods, "Anul");

        Assert.Equal(["Anul 2010", "Anul 2011"], years.Select(o => o.Label));
        Assert.Equal([2010, 2011], years.Select(o => TempoLocalityBuilder.ParseYear(o.Label)));
    }

    [Fact]
    public void Months_without_a_year_option_or_no_yearly_option_stop_the_build()
    {
        var mixed = Assert.Throws<InvalidDataException>(() => TempoLocalityBuilder.YearOptions("SOM101E", Som101ePeriods, null));
        Assert.Contains("needs the spec's 'yearOption'", mixed.Message, StringComparison.Ordinal);
        var none = Assert.Throws<InvalidDataException>(() => TempoLocalityBuilder.YearOptions("SOM101E", Som101ePeriods, "Anii"));
        Assert.Contains("no option of 'Perioade' is labelled 'Anii <year>'", none.Message, StringComparison.Ordinal);

        // A plain "Ani" dimension still reads every option.
        var plain = new TempoDimension(3, "Ani", [new("Anul 2024", 1, null), new("Anul 2025", 2, null)]);
        Assert.Equal(2, TempoLocalityBuilder.YearOptions("LOC104B", plain, null).Count);
    }

    [Fact]
    public void Each_dataset_has_unique_indicators_taken_from_INS_totals()
    {
        Assert.True(DatasetSpecs.Embedded.Of<TempoLocalitySpec>().Count >= 22); // exact counts: DatasetSpecLoaderTests counts the files on disk
        foreach (var spec in DatasetSpecs.Embedded.Of<TempoLocalitySpec>())
        {
            Assert.NotEmpty(spec.Indicators);
            Assert.Equal(spec.Indicators.Count, spec.Indicators.Select(i => i.Definition.Id).Distinct().Count());
            Assert.All(spec.Indicators, i => Assert.Empty(i.Definition.DerivedLevels));
        }
    }

    // GOS118A's real figures for Tulcea town (thousand m³), 2021–2022, on the test geography; the other town stands for the rest of the county.
    private static TempoLocalityBuilder.CountyResult Gas(string total2022, string? total = "gas_supplied") => TempoLocalityBuilder.ReadCounty(
        TempoTable.Parse(Header + $"""
            Total, Alba, TOTAL, Anul 2021, Numar, 34182
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2021, Numar, 31463
            Total, Alba, 1213 MUNICIPIUL AIUD, Anul 2021, Numar, 2719
            din care: pentru uz casnic, Alba, TOTAL, Anul 2021, Numar, 10995
            din care: pentru uz casnic, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2021, Numar, 8855
            din care: pentru uz casnic, Alba, 1213 MUNICIPIUL AIUD, Anul 2021, Numar, 2140
            Total, Alba, TOTAL, Anul 2022, Numar, {total2022}
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2022, Numar, {total2022}
            din care: pentru uz casnic, Alba, TOTAL, Anul 2022, Numar, 2842
            din care: pentru uz casnic, Alba, 1213 MUNICIPIUL AIUD, Anul 2022, Numar, 2842
            """, 6).Rows,
        Listed, new Dictionary<string, string> { ["Total"] = "gas_supplied", ["din care: pentru uz casnic"] = "gas_supplied_household" },
        TestGeography.Create(), "GOS118A Tulcea", totalIndicator: total);

    [Fact]
    public void A_large_part_that_vanishes_while_its_total_stays_gets_no_zero_and_is_named()
    {
        var result = Gas("25659");

        Assert.DoesNotContain(result.Observations, o => o is { IndicatorId: "gas_supplied_household", GeoId: "RO_1017", Period: "2022" });
        var problem = Assert.Single(result.Problems);
        Assert.Equal(("value.zero_not_believed", true), (problem.Code, problem.Warning));
        Assert.Contains("Municipiul Alba Iulia 2022 (gas_supplied_household, 8855 in 2021)", problem.Message, StringComparison.Ordinal);
        // Aiud's total has no row in 2022: a total is no part of anything, so its 0 stands.
        Assert.Contains(result.Observations, o => o is { IndicatorId: "gas_supplied", GeoId: "RO_1213", Period: "2022", Value: 0 });
    }

    [Fact]
    public void A_part_that_falls_with_its_total_or_has_none_is_zero()
    {
        // Orbeni, 2009: the total fell with the household gas (1,552 to 47).
        Assert.Contains(Gas("1500").Observations, o => o is { IndicatorId: "gas_supplied_household", GeoId: "RO_1017", Period: "2022", Value: 0 });
        Assert.Contains(Gas("25659", total: null).Observations, o => o is { IndicatorId: "gas_supplied_household", GeoId: "RO_1017", Period: "2022", Value: 0 });
    }
}
