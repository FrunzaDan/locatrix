using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// The tempo-county kind (wave 14 N): TEMPO matrices by [category,] county. The rows below are real pivot rows (fetched
/// 2026-12-04) for the counties of a small geography: two regions with two counties each. INS's national TOTAL rows are
/// set to fit these four counties where a test needs them to (marked), not INS's real totals.
/// </summary>
public sealed class TempoCountyTests : IDisposable
{
    private static readonly HashSet<string> NoneAdditive = new(StringComparer.Ordinal);

    private readonly string _directory = Directory.CreateTempSubdirectory("locatrix-tempo-county-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    /// <summary>Romania with Centru (Alba, Brașov) and București-Ilfov (București, Ilfov), real NUTS 2024 codes.</summary>
    private static GeographyReference Geography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO12", "RO", GeoLevels.Nuts2, "Centru", "RO", RomanianCodes.Of(nuts: "RO12")),
            new("RO32", "RO", GeoLevels.Nuts2, "București-Ilfov", "RO", RomanianCodes.Of(nuts: "RO32")),
            new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of(siruta: "10", nuts: "RO121", countyCode: "1")),
            new("RO122", "RO", GeoLevels.Nuts3, "Brașov", "RO", RomanianCodes.Of(siruta: "84", nuts: "RO122", countyCode: "8")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(siruta: "403", nuts: "RO321", countyCode: "40")),
            new("RO322", "RO", GeoLevels.Nuts3, "Ilfov", "RO", RomanianCodes.Of(siruta: "234", nuts: "RO322", countyCode: "23")),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, null, RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    private static readonly TempoPlaceLabel Sai = new("Mun. Bucuresti -incl. SAI", "RO32", "Bucharest with Ilfov.");

    // TRN104F's place dimension (macroregions, regions, counties), cut to the test geography.
    private static readonly string[] MacroLabels =
        ["TOTAL", "MACROREGIUNEA UNU", "Regiunea CENTRU", "Alba", "Brasov", "Regiunea BUCURESTI - ILFOV", "Ilfov", "Municipiul Bucuresti"];

    // TAN0131's place dimension ("Judete"): no regions, Bucharest and Ilfov as one label.
    private static readonly string[] CountyLabels = ["TOTAL", "Alba", "Brasov", "Mun. Bucuresti -incl. SAI"];

    private static List<string[]> Rows(string csv, bool hasCategory)
    {
        var header = hasCategory ? "Categorie, Judete, Ani, UM: Numar, Valoare\n" : "Judete, Ani, UM: Numar, Valoare\n";
        var rows = TempoTable.Parse(header + csv, hasCategory ? 5 : 4).Rows;
        return hasCategory ? [.. rows] : [.. rows.Select(r => (string[])["", .. r])];
    }

    [Fact]
    public void Publishes_ins_rows_for_counties_regions_and_country_and_reports_what_it_does_not_publish()
    {
        // TRN104F 2025 (no category). TOTAL set to the four counties' sum (the real one is 28240).
        var result = TempoCountyBuilder.ReadTable(Rows("""
            TOTAL, Anul 2025, Numar, 4886
            MACROREGIUNEA UNU, Anul 2025, Numar, 6564
            Regiunea CENTRU, Anul 2025, Numar, 3340
            Alba, Anul 2025, Numar, 257
            Brasov, Anul 2025, Numar, 785
            Regiunea BUCURESTI - ILFOV, Anul 2025, Numar, 3844
            Ilfov, Anul 2025, Numar, 816
            Municipiul Bucuresti, Anul 2025, Numar, 3028
            """, false), MacroLabels, new Dictionary<string, string> { [""] = "road_accidents_injury" },
            new HashSet<string> { "road_accidents_injury" }, Geography(), []);

        Assert.Equal(7, result.Observations.Count);
        Assert.Contains(result.Observations, o => o is { GeoId: "RO", Value: 4886, Period: "2025" });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO121", Value: 257 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO321", Value: 3028 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO32", Value: 3844 }); // INS's row = 816 + 3028
        // INS's Centru row is kept as given; it covers six counties, the test geography has two, so the check reports it.
        Assert.Contains(result.Observations, o => o is { GeoId: "RO12", Value: 3340 });
        Assert.Contains(result.Problems, p => p.Code == IssueCodes.ValueInvalid && p.Message.Contains("RO12 (3340)", StringComparison.Ordinal));
        Assert.DoesNotContain(result.Problems, p => p.Message.Contains("RO32", StringComparison.Ordinal));
        Assert.Contains(result.Problems, p => p is { Code: "geo.level_not_published", Warning: false } && p.Message.Contains("MACROREGIUNEA UNU", StringComparison.Ordinal));
        Assert.Empty(result.RegionSummed);
        Assert.Empty(result.CountrySummed);
        Assert.Equal(0, result.ZerosWritten);
    }

    [Fact]
    public void Publishes_a_spec_label_for_its_place_sums_a_complete_region_and_writes_a_zero_the_total_proves()
    {
        // TAN0131 2025. Bucharest with Ilfov is one label (RO32 by the spec). Brașov's fire row is left out here to stand
        // for a zero TEMPO omits: the TOTAL (set to 653 + 2701) proves it.
        var result = TempoCountyBuilder.ReadTable(Rows("""
            Total, TOTAL, Anul 2025, Numar, 148516
            Total, Alba, Anul 2025, Numar, 11044
            Total, Brasov, Anul 2025, Numar, 18804
            Total, Mun. Bucuresti -incl. SAI, Anul 2025, Numar, 118668
            Incendii, TOTAL, Anul 2025, Numar, 3354
            Incendii, Alba, Anul 2025, Numar, 653
            Incendii, Mun. Bucuresti -incl. SAI, Anul 2025, Numar, 2701
            """, true), CountyLabels, new Dictionary<string, string> { ["Total"] = "igsu_interventions", ["Incendii"] = "igsu_fire_interventions" },
            new HashSet<string> { "igsu_interventions", "igsu_fire_interventions" }, Geography(), [Sai]);

        Assert.Contains(result.Observations, o => o is { IndicatorId: "igsu_interventions", GeoId: "RO32", Value: 118668 });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "igsu_interventions", GeoId: "RO12", Value: 11044 + 18804 });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "igsu_fire_interventions", GeoId: "RO122", Value: 0 });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "igsu_fire_interventions", GeoId: "RO12", Value: 653 });
        Assert.DoesNotContain(result.Observations, o => o.GeoId is "RO321" or "RO322");
        Assert.Equal(1, result.ZerosWritten);
        Assert.Equal(["igsu_fire_interventions", "igsu_interventions"], result.RegionSummed.Order(StringComparer.Ordinal));
        Assert.DoesNotContain(result.Problems, p => p.Warning);
    }

    [Fact]
    public void Writes_no_zero_when_the_total_differs_or_before_a_county_has_rows_and_keeps_ins_row_over_a_spec_label()
    {
        // PNS101D farmers' pensioners, 1996–1997 (real rows; TOTAL set to the counties' sum). Until 1996 Bucharest and
        // Ilfov are one label; from 1997 Ilfov has a row and Bucharest none: TEMPO's omitted zero.
        var rows = Rows("""
            Agricultori, TOTAL, Anul 1996, Numar persoane, 58209
            Agricultori, Regiunea BUCURESTI - ILFOV, Anul 1996, Numar persoane, 20235
            Agricultori, Alba, Anul 1996, Numar persoane, 24073
            Agricultori, Brasov, Anul 1996, Numar persoane, 13901
            Agricultori, Mun. Bucuresti -incl. SAI, Anul 1996, Numar persoane, 20235
            Agricultori, TOTAL, Anul 1997, Numar persoane, 59086
            Agricultori, Regiunea BUCURESTI - ILFOV, Anul 1997, Numar persoane, 20865
            Agricultori, Alba, Anul 1997, Numar persoane, 24247
            Agricultori, Brasov, Anul 1997, Numar persoane, 13974
            Agricultori, Ilfov, Anul 1997, Numar persoane, 20865
            De asigurari sociale de stat, Municipiul Bucuresti, Anul 1997, Numar persoane, 452539
            """, true);
        string[] labels = ["TOTAL", "Regiunea CENTRU", "Alba", "Brasov", "Regiunea BUCURESTI - ILFOV", "Ilfov", "Municipiul Bucuresti", "Mun. Bucuresti -incl. SAI"];
        var farmers = new Dictionary<string, string> { ["Agricultori"] = "pensioners_farmers", ["De asigurari sociale de stat"] = "pensioners_state_insurance" };
        var additive = new HashSet<string> { "pensioners_farmers", "pensioners_state_insurance" };

        var result = TempoCountyBuilder.ReadTable(rows, labels, farmers, additive, Geography(), [Sai]);

        Assert.Single(result.Observations, o => o is { IndicatorId: "pensioners_farmers", GeoId: "RO32", Period: "1996", Value: 20235 });
        Assert.DoesNotContain(result.Observations, o => o is { IndicatorId: "pensioners_farmers", GeoId: "RO321" or "RO322", Period: "1996" });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "pensioners_farmers", GeoId: "RO321", Period: "1997", Value: 0 });
        Assert.Contains(result.Problems, p => p is { Code: "value.same_place_twice", Warning: false });
        Assert.DoesNotContain(result.Problems, p => p.Warning);

        // The same rows with a 1997 TOTAL that does not match: no zero, and the difference is reported.
        rows[5] = ["Agricultori", "TOTAL", "Anul 1997", "Numar persoane", "1649115"];
        var differs = TempoCountyBuilder.ReadTable(rows, labels, farmers, additive, Geography(), [Sai]);
        Assert.DoesNotContain(differs.Observations, o => o is { IndicatorId: "pensioners_farmers", GeoId: "RO321", Period: "1997" });
        Assert.Contains(differs.Problems, p => p.Code == IssueCodes.ValueInvalid && p.Message.Contains("pensioners_farmers 1997", StringComparison.Ordinal));
    }

    [Fact]
    public void Writes_no_zero_for_a_county_whose_values_a_spec_label_gives_together_with_another()
    {
        // POP206C 1994 (real rows; TOTALs set to the four counties' sums): total deaths per county, but the deaths from
        // neoplasms of Bucharest and Ilfov only together, as "Mun. Bucuresti -incl. SAI" (= INS's region row).
        var result = TempoCountyTests.Read("""
            Total, TOTAL, Anul 1994, Numar persoane, 36558
            Total, Alba, Anul 1994, Numar persoane, 4811
            Total, Brasov, Anul 1994, Numar persoane, 5846
            Total, Regiunea BUCURESTI - ILFOV, Anul 1994, Numar persoane, 25901
            Total, Ilfov, Anul 1994, Numar persoane, 3503
            Total, Municipiul Bucuresti, Anul 1994, Numar persoane, 22398
            Tumori, TOTAL, Anul 1994, Numar persoane, 6653
            Tumori, Alba, Anul 1994, Numar persoane, 654
            Tumori, Brasov, Anul 1994, Numar persoane, 1008
            Tumori, Regiunea BUCURESTI - ILFOV, Anul 1994, Numar persoane, 4991
            Tumori, Mun. Bucuresti -incl. SAI, Anul 1994, Numar persoane, 4991
            """);

        Assert.DoesNotContain(result.Observations, o => o is { IndicatorId: "deaths_neoplasms", GeoId: "RO321" or "RO322" });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "deaths_neoplasms", GeoId: "RO32", Value: 4991 });
        Assert.Contains(result.Observations, o => o is { IndicatorId: "deaths_all_causes", GeoId: "RO322", Value: 3503 });
        Assert.DoesNotContain(result.Observations, o => o is { IndicatorId: "deaths_all_causes", GeoId: "RO32", Value: 0 });
        Assert.Equal(0, result.ZerosWritten);
        Assert.DoesNotContain(result.Problems, p => p.Warning);
    }

    private static TempoCountyBuilder.TableResult Read(string csv) => TempoCountyBuilder.ReadTable(Rows(csv, true),
        [.. MacroLabels, "Mun. Bucuresti -incl. SAI"], new Dictionary<string, string> { ["Total"] = "deaths_all_causes", ["Tumori"] = "deaths_neoplasms" },
        new HashSet<string> { "deaths_all_causes", "deaths_neoplasms" }, Geography(), [Sai]);

    [Fact]
    public void Reports_a_spec_label_that_disagrees_with_ins_row_and_keeps_ins_row()
    {
        // PNS102D farmers' average pension 1996 (real rows, old lei): the region row and the Bucharest-with-Ilfov row differ by 1.
        var result = TempoCountyBuilder.ReadTable(Rows("""
            Agricultori, Regiunea BUCURESTI - ILFOV, Anul 1996, Lei, 21947
            Agricultori, Mun. Bucuresti -incl. SAI, Anul 1996, Lei, 21948
            """, true), ["Regiunea BUCURESTI - ILFOV", "Mun. Bucuresti -incl. SAI"], new Dictionary<string, string> { ["Agricultori"] = "average_pension_farmers" },
            NoneAdditive, Geography(), [Sai]);

        Assert.Equal(21947, Assert.Single(result.Observations).Value);
        Assert.Contains(result.Problems, p => p is { Code: IssueCodes.DuplicateObservation, Warning: true } && p.Message.Contains("21948", StringComparison.Ordinal));
    }

    [Fact]
    public void Leaves_averages_as_ins_gives_them_never_summed_or_zeroed()
    {
        // PNS102D farmers' average pension 2025 (real rows): no region row; Bucharest's row (888) left out to stand for a gap.
        var result = TempoCountyBuilder.ReadTable(Rows("""
            Agricultori, TOTAL, Anul 2025, Lei, 1041
            Agricultori, Ilfov, Anul 2025, Lei, 880
            """, true), ["TOTAL", "Ilfov", "Municipiul Bucuresti"], new Dictionary<string, string> { ["Agricultori"] = "average_pension_farmers" },
            NoneAdditive, Geography(), []);

        Assert.Equal(2, result.Observations.Count); // the country and Ilfov, as INS gives them
        Assert.DoesNotContain(result.Observations, o => o.GeoId is "RO32" or "RO321");
        Assert.Empty(result.Problems);
        Assert.Empty(result.RegionSummed);
    }

    [Fact]
    public void Writes_no_zero_from_rounded_decimals_and_allows_their_rounding()
    {
        // AGR306A timber harvested 1990, thousand m³ (real rows). Bucharest has no row; TOTAL set to the three others.
        var result = TempoCountyBuilder.ReadTable(Rows("""
            Total, TOTAL, Anul 1990, Mii metri cubi, 1166.1
            Total, Regiunea BUCURESTI - ILFOV, Anul 1990, Mii metri cubi, 62.4
            Total, Alba, Anul 1990, Mii metri cubi, 556
            Total, Brasov, Anul 1990, Mii metri cubi, 547.6
            Total, Ilfov, Anul 1990, Mii metri cubi, 62.4
            Total, Municipiul Bucuresti, Anul 2024, Mii metri cubi, .3
            """, true), MacroLabels, new Dictionary<string, string> { ["Total"] = "timber_harvested" },
            new HashSet<string> { "timber_harvested" }, Geography(), []);

        Assert.DoesNotContain(result.Observations, o => o is { GeoId: "RO321", Period: "1990" });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO321", Period: "2024", Value: 0.3 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO12", Period: "1990", Value: 556 + 547.6 }); // summed: no INS row here
        Assert.Equal(0, result.ZerosWritten);
        Assert.DoesNotContain(result.Problems, p => p.Warning); // 1166.1 vs 1166.0: within the rounding of five values
        Assert.Equal(0.25, SpecChecks.SumTolerance(1, 4), 10);
        Assert.Equal(0.5, SpecChecks.SumTolerance(0, 40));
    }

    [Fact]
    public void Sums_the_country_only_when_every_county_or_its_region_has_a_value()
    {
        // TAN0131 SMURD 2025 (real rows) without a TOTAL row: Alba + Brașov + Bucharest with Ilfov.
        string[] labels = ["Alba", "Brasov", "Mun. Bucuresti -incl. SAI"];
        var indicator = new Dictionary<string, string> { ["Interventii SMURD"] = "igsu_smurd_interventions" };
        var additive = new HashSet<string> { "igsu_smurd_interventions" };
        var complete = TempoCountyBuilder.ReadTable(Rows("""
            Interventii SMURD, Alba, Anul 2025, Numar, 9031
            Interventii SMURD, Brasov, Anul 2025, Numar, 16570
            Interventii SMURD, Mun. Bucuresti -incl. SAI, Anul 2025, Numar, 98442
            """, true), labels, indicator, additive, Geography(), [Sai]);

        Assert.Contains(complete.Observations, o => o is { GeoId: "RO", Value: 9031 + 16570 + 98442 });
        Assert.Equal("igsu_smurd_interventions", Assert.Single(complete.CountrySummed));

        var missing = TempoCountyBuilder.ReadTable(Rows("""
            Interventii SMURD, Alba, Anul 2025, Numar, 9031
            Interventii SMURD, Mun. Bucuresti -incl. SAI, Anul 2025, Numar, 98442
            """, true), labels, indicator, additive, Geography(), [Sai]);

        Assert.DoesNotContain(missing.Observations, o => o.GeoId is "RO" or "RO12");
        Assert.Empty(missing.CountrySummed);
        Assert.Contains(missing.Problems, p => p is { Code: "value.region_incomplete", Warning: false });
    }

    [Fact]
    public void Reports_labels_that_match_no_place_and_refuses_a_spec_place_the_geography_lacks()
    {
        var result = TempoCountyBuilder.ReadTable(Rows("""
            Total, TOTAL, Anul 2025, Numar, 11044
            Total, Alba, Anul 2025, Numar, 11044
            Total, Mun. Bucuresti -incl. SAI, Anul 2025, Numar, 118668
            """, true), CountyLabels, new Dictionary<string, string> { ["Total"] = "igsu_interventions" },
            new HashSet<string> { "igsu_interventions" }, Geography(), []);

        Assert.Contains(result.Problems, p => p is { Code: IssueCodes.GeoUnmatched, Warning: true } && p.Message.Contains("Mun. Bucuresti -incl. SAI", StringComparison.Ordinal));
        Assert.DoesNotContain(result.Observations, o => o.GeoId is "RO32" or "RO321");

        var error = Assert.Throws<InvalidDataException>(() => TempoCountyBuilder.ReadTable([], CountyLabels,
            new Dictionary<string, string>(), NoneAdditive, Geography(), [Sai with { GeoId = "RO99" }]));
        Assert.Contains("RO99", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_the_layouts_of_county_matrices_and_refuses_others()
    {
        static TempoDimension Dim(string label) => new(1, label, [new TempoOption("Total", 1, null)]);
        static TempoMatrix Matrix(params string[] labels) => new("M", null, [.. labels.Select(Dim)], new TempoDetails(labels.Length, 0, 0));

        var pensions = TempoCountyBuilder.CountyLayout.Of("PNS102D", Matrix("Tipuri de asigurari sociale", "Macroregiuni, regiuni de dezvoltare si judete", "Perioade", "UM: Lei"), true);
        Assert.Equal("Perioade", pensions.Years.Label);
        var accidents = TempoCountyBuilder.CountyLayout.Of("TRN104F", Matrix("Macroregiuni, regiuni de dezvoltare si judete", "Ani", "UM: Numar"), false);
        Assert.Null(accidents.Category);
        Assert.False(pensions.CategoryAfterPlaces);
        // TFT0522 (TEMPO metadata, 2026-12-04): places, "Sexe", "Ani", "Unitati de masura".
        var victims = TempoCountyBuilder.CountyLayout.Of("TFT0522", Matrix("Macroregiuni, regiuni de dezvoltare si judete", "Sexe", "Ani", "Unitati de masura"), true);
        Assert.True(victims.CategoryAfterPlaces);
        Assert.Equal("Sexe", victims.Category!.Label);
        Assert.Equal("Macroregiuni, regiuni de dezvoltare si judete", victims.Places.Label);
        Assert.Equal(["Feminin", "Cluj", "Anul 2024", "Persoane la 100000 locuitori", "151.2"],
            TempoCountyBuilder.CategoryFirst(["Cluj", "Feminin", "Anul 2024", "Persoane la 100000 locuitori", "151.2"]));
        Assert.Equal(["Feminin", "Cluj", "Anul 2024", "Persoane la 100000 locuitori", "151.2"],
            victims.PivotRow(["Cluj", "Feminin", "Anul 2024", "Persoane la 100000 locuitori", "151.2"]));
        Assert.Equal([[1], [2], [3], [4]], victims.Selection([2], [1], [3], [4]));
        Assert.Equal([[2], [1], [3], [4]], pensions.Selection([2], [1], [3], [4]));
        Assert.Equal([[1], [3], [4]], accidents.Selection(null, [1], [3], [4]));
        Assert.Equal(["", "Cluj", "Anul 2024", "Numar", "7"], accidents.PivotRow(["Cluj", "Anul 2024", "Numar", "7"]));

        Assert.Throws<InvalidDataException>(() => TempoCountyBuilder.CountyLayout.Of("X", Matrix("Sexe", "Varste", "Judete", "Ani", "UM: Numar"), true));
        Assert.Throws<InvalidDataException>(() => TempoCountyBuilder.CountyLayout.Of("X", Matrix("Judete", "Localitati", "Ani", "UM: Numar"), true));
    }

    [Fact]
    public void Reads_a_matrix_with_a_fixed_dimension_and_queries_it_in_the_matrix_order()
    {
        // SCL109B (TEMPO metadata, 2026-12-06): levels, forms of education, places, years, unit; options cut.
        static TempoDimension Dim(int code, string label, params (string Label, int Id)[] options) => new(code, label, [.. options.Select(o => new TempoOption(o.Label, o.Id, null))]);
        var matrix = new TempoMatrix("SCL109B", null,
        [
            Dim(1, "Niveluri de educatie", ("Total ", 23575), ("Invatamant preuniversitar ", 23576)),
            Dim(2, "Forme de invatamant", ("Total ", 8454), ("Invatamant la distanta ", 10167)),
            Dim(3, "Macroregiuni, regiuni de dezvoltare si judete", ("TOTAL", 112), ("Alba", 3064)),
            Dim(4, "Ani", ("Anul 2024", 4893)),
            Dim(5, "UM: Numar persoane", ("Numar persoane", 9685)),
        ], new TempoDetails(5, 0, 3));

        var levels = TempoCountyBuilder.CountyLayout.Of("SCL109B", matrix, true, new Dictionary<string, string> { ["Forme de invatamant"] = "Total" });
        Assert.Equal("Niveluri de educatie", levels.Category!.Label);
        Assert.Equal([[23575, 23576], [8454], [112, 3064], [4893], [9685]], levels.Selection([23575, 23576], [112, 3064], [4893], [9685]));
        Assert.Equal(["Total", "Alba", "Anul 2024", "Numar persoane", "8043"],
            levels.PivotRow(["Total", "Total", "Alba", "Anul 2024", "Numar persoane", "8043"]));
        Assert.Empty(levels.PivotRow(["Total", "Alba", "Anul 2024", "Numar persoane", "8043"]));

        var forms = TempoCountyBuilder.CountyLayout.Of("SCL109B", matrix, true, new Dictionary<string, string> { ["Niveluri de educatie"] = "Total" });
        Assert.Equal("Forme de invatamant", forms.Category!.Label);
        Assert.Equal([[23575], [10167], [112, 3064], [4893], [9685]], forms.Selection([10167], [112, 3064], [4893], [9685]));

        // Without the fixed dimension the layout is refused, as before; a fixed dimension or option the matrix lacks stops the build.
        Assert.Throws<InvalidDataException>(() => TempoCountyBuilder.CountyLayout.Of("SCL109B", matrix, true));
        Assert.Contains("not a dimension", Assert.Throws<InvalidDataException>(() => TempoCountyBuilder.CountyLayout.Of("SCL109B", matrix, true, new Dictionary<string, string> { ["Sexe"] = "Total" })).Message, StringComparison.Ordinal);
        Assert.Contains("option 'Seral' not found", Assert.Throws<InvalidDataException>(() => TempoCountyBuilder.CountyLayout.Of("SCL109B", matrix, true, new Dictionary<string, string> { ["Forme de invatamant"] = "Seral" })).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void An_indicators_own_fixed_options_replace_the_files_for_the_same_dimension()
    {
        var file = new Dictionary<string, string> { ["Forme de invatamant"] = "Total", ["Sexe"] = "Total" };
        var own = new Dictionary<string, string> { ["FORME DE INVATAMANT"] = "Invatamant la distanta" };

        Assert.Same(file, TempoCountyBuilder.MergeFixed(file, null));
        Assert.Same(file, TempoCountyBuilder.MergeFixed(file, new Dictionary<string, string>()));
        var merged = TempoCountyBuilder.MergeFixed(file, own)!;
        Assert.Equal(2, merged.Count);
        Assert.Equal("Total", merged["Sexe"]);
        Assert.Equal("Invatamant la distanta", merged["FORME DE INVATAMANT"]);
        Assert.Equal(["FORME DE INVATAMANT"], TempoCountyBuilder.MergeFixed(null, own)!.Keys);

        Assert.Equal("", TempoCountyBuilder.FixedKey(null));
        Assert.Equal(TempoCountyBuilder.FixedKey(new Dictionary<string, string> { ["B"] = "2", ["A"] = "1" }), TempoCountyBuilder.FixedKey(new Dictionary<string, string> { ["A"] = "1", ["B"] = "2" }));
        Assert.NotEqual(TempoCountyBuilder.FixedKey(own), TempoCountyBuilder.FixedKey(new Dictionary<string, string> { ["FORME DE INVATAMANT"] = "Invatamant seral" }));

        // The cross: the level is the category, the form the indicator's own fixed option.
        static TempoDimension Dim(int code, string label, params (string Label, int Id)[] options) => new(code, label, [.. options.Select(o => new TempoOption(o.Label, o.Id, null))]);
        var matrix = new TempoMatrix("SCL109B", null,
        [
            Dim(1, "Niveluri de educatie", ("Total ", 23575), ("Invatamant preuniversitar ", 23576)),
            Dim(2, "Forme de invatamant", ("Total ", 8454), ("Invatamant la distanta ", 10167)),
            Dim(3, "Macroregiuni, regiuni de dezvoltare si judete", ("TOTAL", 112), ("Alba", 3064)),
            Dim(4, "Ani", ("Anul 2024", 4893)),
            Dim(5, "UM: Numar persoane", ("Numar persoane", 9685)),
        ], new TempoDetails(5, 0, 3));
        var cross = TempoCountyBuilder.CountyLayout.Of("SCL109B", matrix, true, TempoCountyBuilder.MergeFixed(null, new Dictionary<string, string> { ["Forme de invatamant"] = "Invatamant la distanta" }));
        Assert.Equal([[23576], [10167], [112, 3064], [4893], [9685]], cross.Selection([23576], [112, 3064], [4893], [9685]));
    }

    [Fact]
    public async Task Builds_a_dataset_from_a_matrix_with_annual_periods_flags_and_notes()
    {
        // PNS101D metadata cut to the test geography and one period of each kind; the pivot answers with real county rows
        // and a TOTAL set to their sum.
        const string metadata = """
            {"matrixName":"Numarul mediu trimestrial / anual al pensionarilor pe tipuri de asigurari sociale, macroregiuni, regiuni de dezvoltare si judete",
             "ultimaActualizare":"22-09-2026",
             "dimensionsMap":[
               {"dimCode":1,"label":"Tipuri de asigurari sociale ","options":[{"label":"De asigurari sociale de stat","nomItemId":17632,"parentId":null},{"label":"Agricultori","nomItemId":17633,"parentId":null}]},
               {"dimCode":2,"label":"Macroregiuni, regiuni de dezvoltare si judete","options":[{"label":"TOTAL","nomItemId":112,"parentId":null},{"label":"Alba","nomItemId":3064,"parentId":null},{"label":"Brasov","nomItemId":3071,"parentId":null}]},
               {"dimCode":3,"label":"Perioade","options":[{"label":"Anul 1997","nomItemId":4380,"parentId":null},{"label":"Trimestrul I 1997","nomItemId":4383,"parentId":null}]},
               {"dimCode":4,"label":"UM: Numar persoane","options":[{"label":"Numar persoane","nomItemId":9685,"parentId":null}]}],
             "details":{"nomJud":0,"nomLoc":0,"matMaxDim":4,"matUMSpec":0,"matRegJ":2,"matTime":3}}
            """;
        const string pivot = """
            Tipuri de asigurari sociale , Macroregiuni  regiuni de dezvoltare si judete, Perioade, UM: Numar persoane, Valoare
            Agricultori, TOTAL, Anul 1997, Numar persoane, 38221
            Agricultori, Alba, Anul 1997, Numar persoane, 24247
            Agricultori, Brasov, Anul 1997, Numar persoane, 13974
            """;
        var raw = new CannedRawStore(metadata, pivot, _directory);
        var indicator = new IndicatorDefinition("pensioners_farmers", "Pensioners, farmers", "d", "persons", Aggregation.Sum, 0, []);
        var spec = new TempoCountySpec("ro-test-pensioners", "T", "D", Categories.Economy, ["t"], [new TempoIndicator("PNS101D", "Agricultori", indicator)], ["A note."],
            SeriesBreaks: [new SeriesBreak(1997, "test_break", "test break")]);
        var issues = new IssueLog();

        var output = await new TempoCountyBuilder(new TempoClient(raw), spec).BuildAsync(new BuildContext(raw, Geography(), issues), TestContext.Current.CancellationToken);

        Assert.Contains("\"encQuery\":\"17633:112,3064,3071:4380:9685\"", raw.Body, StringComparison.Ordinal); // the year only, not the quarter
        Assert.Equal(4, output.Observations.Count); // country, Alba, Brașov, Centru (summed)
        Assert.All(output.Observations, o => Assert.Equal("test_break", o.Flag));
        Assert.Equal([GeoLevels.Nuts2], Assert.Single(output.Dataset.Indicators).DerivedLevels);
        Assert.Equal("2026-09-22", output.Dataset.SourceUpdatedAt);
        Assert.Contains(TempoCountyBuilder.CountyNote, output.Dataset.Notes);
        Assert.Contains(TempoCountyBuilder.RegionSumNote, output.Dataset.Notes);
        Assert.DoesNotContain(TempoCountyBuilder.ZeroNote, output.Dataset.Notes);
        Assert.Contains("INS TEMPO matrix PNS101D: Numarul mediu trimestrial / anual al pensionarilor pe tipuri de asigurari sociale, macroregiuni, regiuni de dezvoltare si judete", output.Dataset.Notes);
        Assert.Equal("test break", output.Dataset.FlagLabels!["test_break"]);
    }

    /// <summary>Serves the metadata for GET and the pivot text for POST, keeping the last POST body.</summary>
    private sealed class CannedRawStore(string metadata, string pivot, string directory) : IRawStore
    {
        public string Body { get; private set; } = "";

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => Serve(url, metadata);

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct)
        {
            Body = jsonBody;
            return Serve(url, pivot);
        }

        private Task<RawFile> Serve(string url, string text)
        {
            var path = Path.Combine(directory, $"{Guid.NewGuid():N}.txt");
            File.WriteAllText(path, text);
            return Task.FromResult(new RawFile(url, path, "test", DateTimeOffset.UnixEpoch, FromCache: false));
        }
    }
}
