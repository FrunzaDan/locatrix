using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Census;

public class CensusVillagesTests
{
    // Rows of table 1.22 as INS writes them (county, code, name, residents); the county and country rows are cut to the two UATs.
    private static readonly IReadOnlyList<string[]> Rows =
    [
        ["1.22. POPULATIA REZIDENTA PE SEXE, JUDETE, MUNICIPII, ORASE, COMUNE SI SATE, LA 1 DECEMBRIE 2021"],
        ["ROMÂNIA", "", "", "1738"],
        ["", "", "ALBA", "1738"],
        ["ALBA", "1017", "MUNICIPIUL ALBA IULIA", "1070"],
        ["ALBA", "1026", "  ALBA IULIA", "1070"],
        ["ALBA", "1213", "MUNICIPIUL AIUD", "668"],
        ["ALBA", "1222", "  AIUD", "597"],
        ["ALBA", "1259", "  MĂGINA", "70"],
        ["ALBA", "1320", "  ȚIFRA", "*"],
        ["        *- valoare confidentiala"],
    ];

    [Fact]
    public void A_hidden_locality_is_counted_apart_and_its_number_is_never_worked_out()
    {
        var issues = new IssueLog();

        var result = CensusVillagesBuilder.Count(CensusVillagesBuilder.Read(Rows), TestGeography.Create(), issues)
            .ToDictionary(o => (o.IndicatorId, o.GeoId), o => (o.Value, o.Flag));

        Assert.Equal((3d, (string?)null), result[("localities", "RO_1213")]);
        Assert.Equal((1d, "at_least"), result[("localities_under_100", "RO_1213")]);
        Assert.Equal((1d, (string?)null), result[("localities_500_to_999", "RO_1213")]);
        Assert.Equal((1d, (string?)null), result[("localities_hidden", "RO_1213")]);
        Assert.Equal((10.5, "at_least"), result[("residents_in_localities_under_100_share", "RO_1213")]);
        Assert.Equal((0d, (string?)null), result[("residents_in_localities_under_500_share", "RO_1017")]);
        Assert.Equal((4d, (string?)null), result[("localities", "RO121")]);
        Assert.Equal((4d, (string?)null), result[("localities", "RO")]);
        Assert.Single(issues.Issues, i => i.Code == "census.confidential");
        Assert.DoesNotContain(issues.Issues, i => i.Severity == Locatrix.Domain.Build.IssueSeverity.Warning);
    }

    [Fact]
    public void Bucharest_is_one_locality_not_its_sectors()
    {
        var table = CensusVillagesBuilder.Read(
        [
            ["SATE"],
            ["ROMÂNIA", "", "", "1716961"],
            ["", "", "MUNICIPIUL BUCUREȘTI", "1716961"],
            ["MUNICIPIUL BUCUREȘTI", "179132", "MUNICIPIUL BUCUREȘTI", "1716961"],
            ["MUNICIPIUL BUCUREȘTI", "179141", "  BUCUREȘTI SECTORUL 1", "217367"],
        ]);

        Assert.Equal([1716961d], Assert.Single(table.Uats).Localities);
    }
}
