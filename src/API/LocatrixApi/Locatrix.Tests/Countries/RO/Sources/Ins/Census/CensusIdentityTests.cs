using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Locatrix.Tests.Core.Specs;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Census;

public class CensusIdentityTests
{
    // Real rows of sheet 2.2.2 of table 2.02 (Tabel-2.02.1-si-Tabel-2.02.2.xlsx, uploaded 2023-06, read 2026-12-04), cells
    // separated by '|'. The ALBA and ROMANIA rows are INS's; the test geography holds only two of Alba's UATs, so the sums
    // of ALBA are reported as differing (expected here).
    private const string Header = """
        2.2.2 POPULATIA REZIDENTA DUPA ETNIE, PE JUDETE, MUNICIPII, ORASE, COMUNE, LA 1 DECEMBRIE 2021
        JUDET MUNICIPIU, ORAS, COMUNA|POPULATIA REZIDENTA TOTAL|ETNIA
        ||Români|Maghiari|Romi|Ucraineni|Germani|Turci|Rusi-Lipoveni|Tatari|Sarbi|Slovaci|Bulgari|Croati|Greci|Italieni|Evrei|Cehi|Polonezi|Ruteni|Armeni|Albanezi|Macedoneni|Alta etnie|Informație nedisponibila
        A|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24
        |||||||||||||||||||||||
        """;

    private const string Romania = "ROMÂNIA|19053815|14801442|1002151|569477|45835|22907|20945|19394|18156|12026|10232|5975|4842|2086|4039|2378|1576|2137|834|1213|645|1089|19510|2484926";
    private const string Alba = "ALBA|325941|268753|11494|13041|19|544|29|10|*|3|17|6|*|*|68|14|8|4|20|*|*|-|124|31780";
    private const string AlbaIulia = "  MUNICIPIUL ALBA IULIA|64227|53788|727|571|4|66|15|8|*|-|*|4|-|*|28|10|-|-|18|*|-|-|56|8927";
    private const string Aiud = "  MUNICIPIUL AIUD|21307|15355|2766|844|*|4|*|*|-|*|-|*|-|-|*|*|-|*|-|-|*|-|10|2316";
    private const string Bucharest = "MUNICIPIUL BUCUREȘTI|1716961|1252190|2168|10740|355|1011|1342|844|719|147|41|239|19|553|433|906|22|123|4|390|56|80|5703|438876";
    private const string BucharestUat = "  MUNICIPIUL BUCUREȘTI|1716961|1252190|2168|10740|355|1011|1342|844|719|147|41|239|19|553|433|906|22|123|4|390|56|80|5703|438876";

    private static List<string[]> Rows(params string[] lines) =>
        lines.SelectMany(l => l.Split('\n')).Select(l => l.Split('|')).ToList();

    private static double? Value(List<Observation> observations, string indicator, string geo) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

    [Fact]
    public void Reads_ethnicity_with_every_group_and_the_county_listed_twice_for_Bucharest()
    {
        var geography = TestGeography.Create();
        var table = CensusTableBuilder.Read(Rows(Header, Romania, Alba, AlbaIulia, Aiud, Bucharest, BucharestUat), KindSpecs.Census("ro-census-2021-ethnicity"), geography);
        var issues = new IssueLog();
        var observations = CensusTableBuilder.Match(table, KindSpecs.Census("ro-census-2021-ethnicity"), geography, issues);

        Assert.Equal(2, table.Blocks.Count);
        Assert.Equal(53788, Value(observations, "ethnicity_romanian", "RO_1017"));
        Assert.Equal(727, Value(observations, "ethnicity_hungarian", "RO_1017"));
        Assert.Equal(8927, Value(observations, "ethnicity_unknown", "RO_1017"));
        Assert.Null(Value(observations, "ethnicity_ukrainian", "RO_1213"));
        Assert.Equal(0, Value(observations, "ethnicity_tatar", "RO_1213"));
        Assert.Equal(2766, Value(observations, "ethnicity_hungarian", "RO_1213"));
        Assert.Equal(10740, Value(observations, "ethnicity_roma", "RO_179132"));
        Assert.Equal(10740, Value(observations, "ethnicity_roma", "RO321"));
        Assert.Equal(325941, Value(observations, "ethnicity_total", "RO121"));
        Assert.Equal(19053815, Value(observations, "ethnicity_total", "RO"));
        Assert.Equal(1, observations.Count(o => o.IndicatorId == "ethnicity_total" && o.GeoId == "RO_179132"));

        // Bucharest's groups add up to its total; the other rows hide cells, so INS's identity is not checked there.
        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("MUNICIPIUL BUCURE", StringComparison.Ordinal));
        var confidential = issues.Issues.Single(i => i.Code == "value.confidential");
        Assert.StartsWith("18 confidential cells", confidential.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Reports_the_residents_confidential_cells_hide_with_the_largest_gaps_and_the_county_rows_share()
    {
        // Alba Iulia: 64,227 residents, its published groups add up to 64,222 (5 hidden); Aiud 21,307 vs 21,295 (12 hidden).
        // The ALBA row holds, for instance, 68 Italians where its two UATs publish 28 (40 hidden in the UAT rows).
        var geography = TestGeography.Create();
        var spec = KindSpecs.Census("ro-census-2021-ethnicity");
        var issues = new IssueLog();
        CensusTableBuilder.Match(CensusTableBuilder.Read(Rows(Header, Romania, Alba, AlbaIulia, Aiud, Bucharest, BucharestUat), spec, geography), spec, geography, issues);

        var issue = issues.Issues.Single(i => i.Code == CensusConfidentialGaps.Code);
        Assert.Equal(IssueSeverity.Info, issue.Severity); // 17 persons: below CensusConfidentialGaps.MaterialGap
        Assert.Contains("Census table 2.02.1, confidential cells", issue.Message, StringComparison.Ordinal);
        Assert.Contains("ethnicity_total: 17 persons in 2 of 3 UATs are in no published part of it (0 UATs above 5 % of the total); largest: ", issue.Message, StringComparison.Ordinal);
        Assert.Matches(@"largest: [^;]+ RO_1213 12 of 21,307 \(0\.1 %\); [^;]+ RO_1017 5 of 64,227 \(0\.0 %\)\.", issue.Message);
        Assert.Contains("ethnicity_italian 40, ethnicity_slovak 17, ethnicity_ukrainian 15, ethnicity_turkish 14, ethnicity_jewish 4 and 4 more columns.", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_table_whose_rows_add_up_reports_no_gap()
    {
        var geography = TestGeography.Create();
        var spec = KindSpecs.Census("ro-census-2021-ethnicity");
        var issues = new IssueLog();
        CensusTableBuilder.Match(CensusTableBuilder.Read(Rows(Header, Romania, Bucharest, BucharestUat), spec, geography), spec, geography, issues);

        Assert.DoesNotContain(issues.Issues, i => i.Code == CensusConfidentialGaps.Code);
    }

    [Fact]
    public void Every_group_has_a_share_of_its_own_table_total_with_no_direction()
    {
        var shares = DatasetSpecs.Embedded.Of<RatioDatasetSpec>().Single(s => s.Id == "ro-census-2021-identity-shares");
        var groups = KindSpecs.CensusIdentityTables
            .SelectMany(t => t.Indicators.Skip(1).Select(i => (Table: t.DatasetId, Group: i.Id, Total: t.Indicators[0].Id)))
            .ToList();

        Assert.Equal(groups.Select(g => g.Group + "_share"), shares.Ratios.Select(r => r.Indicator.Id));
        Assert.All(shares.Ratios.Zip(groups), pair =>
        {
            var (ratio, group) = pair;
            Assert.Equal((group.Table, group.Group), (ratio.Numerator.Terms.Single().Input.DatasetId, ratio.Numerator.Terms.Single().Input.IndicatorId));
            Assert.Equal((group.Table, group.Total), (ratio.Denominator.Terms.Single().Input.DatasetId, ratio.Denominator.Terms.Single().Input.IndicatorId));
            Assert.Equal((IndicatorSensitivity.Identity, "%", 2, 100.0), (ratio.Indicator.Sensitivity, ratio.Indicator.Unit, ratio.Indicator.Decimals, ratio.Scale));
            Assert.Null(ratio.Indicator.Direction);
            Assert.Equal(Aggregation.None, ratio.Indicator.Aggregation);
        });
    }

    [Fact]
    public void Every_indicator_is_identity_data_and_every_group_is_a_part_of_its_total()
    {
        foreach (var spec in KindSpecs.CensusIdentityTables)
        {
            Assert.Equal(24, spec.Columns);
            var total = spec.Indicators[0];
            Assert.All(spec.Indicators, i =>
            {
                Assert.Equal(IndicatorSensitivity.Identity, i.Sensitivity);
                Assert.Null(i.Direction);
            });
            Assert.Null(total.PartOf);
            Assert.All(spec.Indicators.Skip(1), i => Assert.Equal(total.Id, i.PartOf));
            Assert.Equal(spec.Indicators.Count, spec.Indicators.Select(i => i.Id).Distinct(StringComparer.Ordinal).Count());
            var identity = Assert.Single(spec.Identities);
            Assert.Equal(0, identity.Total);
            Assert.Equal(Enumerable.Range(1, 23), identity.Parts);
        }
    }

    [Fact]
    public void Reports_a_row_whose_groups_do_not_add_up()
    {
        var wrong = BucharestUat.Replace("|2168|", "|2169|", StringComparison.Ordinal);
        var geography = TestGeography.Create();
        var issues = new IssueLog();
        CensusTableBuilder.Match(
            CensusTableBuilder.Read(Rows(Header, Romania, Bucharest, wrong), KindSpecs.Census("ro-census-2021-ethnicity"), geography),
            KindSpecs.Census("ro-census-2021-ethnicity"), geography, issues);

        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("differ from column 1 (1716961)", StringComparison.Ordinal));
    }

    [Fact]
    public void Rejects_a_table_whose_header_changed()
    {
        Assert.Throws<InvalidDataException>(() =>
            CensusTableBuilder.Read(Rows(Header.Replace("Maghiari", "Unguri", StringComparison.Ordinal), Romania), KindSpecs.Census("ro-census-2021-ethnicity"), TestGeography.Create()));
    }
}
