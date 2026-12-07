using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

public class TempoTests
{
    [Fact]
    public void Parses_pivot_table()
    {
        const string text = "Varste, Sexe, Judete, Localitati , Ani, UM, Valoare\n" +
                            "Total, Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 74219\n";
        var table = TempoTable.Parse(text, 7);
        Assert.Equal("1017 MUNICIPIUL ALBA IULIA", Assert.Single(table.Rows)[3]);
    }

    [Fact]
    public void Rejects_unexpected_table_shape() =>
        Assert.Throws<InvalidDataException>(() => TempoTable.Parse("A, B\n1, 2\n", 7));

    [Fact]
    public void Derives_county_totals_only_when_all_uats_have_values()
    {
        var geography = TestGeography.Create();
        Observation[] uats =
        [
            new("population_domicile", "RO_1017", "2024", 70000),
            new("population_domicile", "RO_1213", "2024", 25000),
            new("population_domicile", "RO_1017", "2025", 71000), // Aiud missing in 2025
            new("population_domicile", "RO_179132", "2024", 2000000),
        ];

        var issues = new IssueLog();
        var derived = LevelSums.Derive(uats, geography, issues, "INS").ToList();

        Assert.Contains(derived, o => o is { GeoId: "RO121", Period: "2024", Value: 95000 });
        Assert.DoesNotContain(derived, o => o is { GeoId: "RO121", Period: "2025" });
        Assert.Contains(issues.Issues, i => i.Message.Contains("RO121 2025", StringComparison.Ordinal));
        // Caraș-Severin has no UATs in the fixture, so no national total can be derived.
        Assert.DoesNotContain(derived, o => o.GeoId == "RO");
    }

    [Fact]
    public void Publishes_INS_county_and_national_totals_where_a_county_has_uats_without_a_value_and_checks_complete_sums()
    {
        // Values as in POP107D (2026-12-03): Alba Iulia 1992 = 72432. Aiud has no 1992 value here, as for a UAT created
        // later; INS's own county and national totals are then published. A complete 2024 sum that differs from INS's
        // total is published and reported.
        var geography = TestGeography.Create();
        Observation[] uats =
        [
            new("population_domicile", "RO_1017", "1992", 72432),
            new("population_domicile", "RO_1017", "2024", 70000),
            new("population_domicile", "RO_1213", "2024", 25000),
        ];
        var ins = new Dictionary<(string, string), double>
        {
            [("RO121", "1992")] = 100000,
            [("RO", "1992")] = 22800000,
            [("RO121", "2024")] = 95001,
        };

        var issues = new IssueLog();
        var derived = LevelSums.Derive(uats, geography, issues, "INS", ins).ToList();

        Assert.Contains(derived, o => o is { GeoId: "RO121", Period: "1992", Value: 100000 });
        Assert.Contains(derived, o => o is { GeoId: "RO", Period: "1992", Value: 22800000 });
        Assert.Contains(derived, o => o is { GeoId: "RO121", Period: "2024", Value: 95000 });
        Assert.Contains(issues.Issues, i => i.Code == "value.ins_total_used" && i.Message.Contains("RO121 1992 (1/2)", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("RO121 2024", StringComparison.Ordinal));
    }
}
