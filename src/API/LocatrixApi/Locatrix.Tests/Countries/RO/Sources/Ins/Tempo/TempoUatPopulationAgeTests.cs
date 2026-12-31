using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

public class TempoUatPopulationAgeTests
{
    // Pivot layout and labels as POP107D returns them (verified 2026-12-04). The values are small made-up numbers that fit
    // the two-UAT test geography; the pivot leaves zero values out, so the rows below omit every zero.
    private const string Header = "Varste si grupe de varsta, Sexe, Judete, Localitati , Ani, UM: Numar persoane, Valoare\n";

    private const string Alba2024 = """
        Total, Total, Alba, TOTAL, Anul 2024, Numar persoane, 35
        0- 4 ani, Total, Alba, TOTAL, Anul 2024, Numar persoane, 12
        5- 9 ani, Total, Alba, TOTAL, Anul 2024, Numar persoane, 3
        85 ani si peste, Total, Alba, TOTAL, Anul 2024, Numar persoane, 20
        Total, Masculin, Alba, TOTAL, Anul 2024, Numar persoane, 16
        0- 4 ani, Masculin, Alba, TOTAL, Anul 2024, Numar persoane, 6
        85 ani si peste, Masculin, Alba, TOTAL, Anul 2024, Numar persoane, 10
        Total, Feminin, Alba, TOTAL, Anul 2024, Numar persoane, 19
        0- 4 ani, Feminin, Alba, TOTAL, Anul 2024, Numar persoane, 6
        5- 9 ani, Feminin, Alba, TOTAL, Anul 2024, Numar persoane, 3
        85 ani si peste, Feminin, Alba, TOTAL, Anul 2024, Numar persoane, 10
        Total, Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 30
        0- 4 ani, Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 10
        85 ani si peste, Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 20
        Total, Masculin, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 14
        0- 4 ani, Masculin, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 4
        85 ani si peste, Masculin, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 10
        Total, Feminin, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 16
        0- 4 ani, Feminin, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 6
        85 ani si peste, Feminin, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 10
        Total, Total, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 5
        0- 4 ani, Total, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 2
        5- 9 ani, Total, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 3
        Total, Masculin, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 2
        0- 4 ani, Masculin, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 2
        Total, Feminin, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 3
        5- 9 ani, Feminin, Alba, 1213 MUNICIPIUL AIUD, Anul 2024, Numar persoane, 3
        """;

    private static readonly string[] Listed = ["1017 MUNICIPIUL ALBA IULIA", "1213 MUNICIPIUL AIUD"];

    /// <summary>POP107D's age options as the metadata lists them: Total, each 5-year group followed by its single years.</summary>
    private static TempoDimension AgeDimension(int groups = TempoUatPopulationAgeBuilder.AgeGroups)
    {
        var options = new List<TempoOption> { new("Total", 1, null) };
        for (var g = 0; g < groups; g++)
        {
            var label = g == groups - 1 ? $"   {5 * g} ani si peste" : $"   {5 * g}-{5 * g + 4} ani";
            options.Add(new(label, options.Count + 1, null));
            if (g < groups - 1)
            {
                options.Add(new($"      {5 * g} ani", options.Count + 1, null));
            }
        }

        return new TempoDimension(1, "Varste si grupe de varsta", options);
    }

    private static readonly TempoDimension SexDimension = new(2, "Sexe", [new("Total ", 105, null), new("Masculin ", 106, null), new("Feminin ", 107, null)]);

    private static PopulationAgeLayout Layout() => PopulationAgeLayout.Of(AgeDimension(), SexDimension);

    private static List<TempoUatPopulationAgeBuilder.Cell> AllCells() =>
    [
        .. Enumerable.Range(0, TempoUatPopulationAgeBuilder.AgeGroups).Select(g => new TempoUatPopulationAgeBuilder.Cell(TempoUatPopulationAgeBuilder.GroupIndicator(g), 1 + g, 0)),
        new(TempoUatPopulationAgeBuilder.Men, 0, 1),
        new(TempoUatPopulationAgeBuilder.Women, 0, 2),
        .. TempoUatPopulationAgeBuilder.AgeGroupsBySex,
    ];

    private static TempoUatPopulationAgeBuilder.CountyResult Read(string body) =>
        TempoUatPopulationAgeBuilder.ReadCounty(TempoTable.Parse(Header + body, 7).Rows, Listed, Layout(), AllCells(), TestGeography.Create());

    private static double? Value(IEnumerable<Observation> observations, string indicator, string geo) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

    [Theory]
    [InlineData("   0- 4 ani", "0–4")]
    [InlineData("   10-14 ani", "10–14")]
    [InlineData("   85 ani si peste", "85+")]
    [InlineData("Total", null)]
    [InlineData("      7 ani", null)]
    public void Reads_INS_age_group_labels(string label, string? band) =>
        Assert.Equal(band, TempoUatPopulationAgeBuilder.BandOf(label));

    [Fact]
    public void Takes_the_eighteen_five_year_groups_and_rejects_a_matrix_whose_groups_changed()
    {
        var layout = Layout();
        Assert.Equal(19, layout.Ages.Count);
        Assert.Equal(1, layout.AgeIndex("0- 4 ani"));
        Assert.Equal(18, layout.AgeIndex("85 ani si peste"));
        Assert.Equal(1, layout.SexIndex("Masculin"));

        Assert.Throws<InvalidDataException>(() => PopulationAgeLayout.Of(AgeDimension(17), SexDimension));
    }

    [Fact]
    public void Finds_a_label_however_it_is_written_and_never_an_unknown_one()
    {
        var layout = Layout();
        for (var time = 0; time < 2; time++) // the second answer is the one remembered
        {
            Assert.Equal((0, 0), (layout.AgeIndex("Total"), layout.SexIndex(" TOTAL ")));
            Assert.Equal((2, 2, 2), (layout.AgeIndex("5- 9 ani"), layout.AgeIndex("   5-9 ANI"), layout.SexIndex("feminin")));
            Assert.Equal((-1, -1, -1), (layout.AgeIndex("7 ani"), layout.AgeIndex("Masculin"), layout.SexIndex("5- 9 ani")));
        }

        var row = "7 ani, Total, Alba, TOTAL, Anul 2024, Numar persoane, 3";
        Assert.Equal($"POP107D: unexpected row '{row}'.", Assert.Throws<InvalidDataException>(() => Read(row)).Message);
    }

    [Fact]
    public void Publishes_INS_rows_and_writes_zero_for_missing_groups_when_the_place_adds_up()
    {
        var result = Read(Alba2024);

        Assert.Empty(result.Problems);
        Assert.Equal(["RO_1017", "RO_1213"], result.ListedUats.Order(StringComparer.Ordinal));
        var o = result.Observations;
        Assert.Equal(10, Value(o, "age_0_4", "RO_1017"));
        Assert.Equal(0, Value(o, "age_5_9", "RO_1017")); // no row: 0, because 10 + 20 = 30
        Assert.Equal(20, Value(o, "age_85_plus", "RO_1017"));
        Assert.Equal(0, Value(o, "age_85_plus", "RO_1213"));
        Assert.Equal(14, Value(o, "population_male", "RO_1017"));
        Assert.Equal(3, Value(o, "population_female", "RO_1213"));
        Assert.Equal(0, Value(o, "female_0_4", "RO_1213"));
        Assert.Equal(3, Value(o, "female_5_9", "RO_1213"));

        // The county is INS's TOTAL row; every one of its 18 groups is published.
        Assert.Equal(12, Value(o, "age_0_4", "RO121"));
        Assert.Equal(19, Value(o, "population_female", "RO121"));
        Assert.Equal(18, o.Count(x => x.GeoId == "RO121" && x.IndicatorId.StartsWith("age_", StringComparison.Ordinal)));
        Assert.True(result.ZerosWritten > 100);
    }

    [Fact]
    public void Leaves_gaps_and_reports_when_the_groups_do_not_add_up_to_the_total()
    {
        var result = Read(Alba2024.Replace(
            "Total, Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 30",
            "Total, Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 31", StringComparison.Ordinal));

        Assert.Null(Value(result.Observations, "age_5_9", "RO_1017"));
        Assert.Equal(10, Value(result.Observations, "age_0_4", "RO_1017"));
        Assert.Contains(result.Problems, p => p.Code == IssueCodes.ValueInvalid && p.Message.Contains("not to the total 31", StringComparison.Ordinal));
        Assert.Contains(result.Problems, p => p.Message.Contains("do not add up to both sexes", StringComparison.Ordinal));
        Assert.Contains(result.Problems, p => p.Message.Contains("the county total (35) differs from the sum of its localities (36)", StringComparison.Ordinal));
    }

    [Fact]
    public void A_UAT_without_rows_in_a_year_has_no_value_and_an_unknown_locality_is_reported()
    {
        var body = string.Join('\n', Alba2024.Split('\n').Where(l => !l.Contains("AIUD", StringComparison.Ordinal)));
        var result = TempoUatPopulationAgeBuilder.ReadCounty(
            TempoTable.Parse(Header + body, 7).Rows, [.. Listed, "99999 COMUNA INEXISTENTA"], Layout(), AllCells(), TestGeography.Create());

        Assert.DoesNotContain(result.Observations, o => o.GeoId == "RO_1213");
        Assert.Contains(result.Problems, p => p is { Code: IssueCodes.GeoUnmatched, Warning: false });
        Assert.Contains(result.Problems, p => p.Message.Contains("differs from the sum of its localities", StringComparison.Ordinal));
    }

    [Fact]
    public void National_rows_are_checked_against_the_county_totals()
    {
        var county = Read(Alba2024);
        var national = Alba2024.Split('\n').Where(l => l.Contains(", TOTAL,", StringComparison.Ordinal))
            .Select(l => l.Replace(", Alba, TOTAL,", ", TOTAL, TOTAL,", StringComparison.Ordinal));
        var result = TempoUatPopulationAgeBuilder.ReadNational(
            TempoTable.Parse(Header + string.Join('\n', national), 7).Rows, Layout(), AllCells(), "RO", county.CountyTotals);

        Assert.Empty(result.Problems);
        Assert.Equal(20, Value(result.Observations, "age_85_plus", "RO"));
        Assert.Equal(0, Value(result.Observations, "age_40_44", "RO"));
    }

    [Fact]
    public void Indicator_ids_and_names_follow_INS_groups()
    {
        var builder = TempoUatPopulationAgeBuilder.AgeGroupsBothSexes(new TempoClient(new ThrowingRawStore()));
        Assert.Equal("ro-population-age-uat", builder.DatasetId);
        Assert.Equal(20, builder.Cells.Count);
        Assert.Equal("age_0_4", builder.Cells[0].Indicator.Id);
        Assert.Equal("Aged 0–4", builder.Cells[0].Indicator.Name);
        Assert.Equal("age_85_plus", builder.Cells[17].Indicator.Id);
        Assert.Equal(36, TempoUatPopulationAgeBuilder.AgeGroupsBySex.Count);
    }

    private sealed class ThrowingRawStore : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) =>
            throw new InvalidOperationException($"No downloads in this test: {url}");

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) =>
            throw new InvalidOperationException($"No downloads in this test: {url}");
    }
}
