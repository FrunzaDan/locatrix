using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Seap;
using Locatrix.Tests.Countries.RO.Geography;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Seap;

public class SeapContractTotalsTests
{
    private static SeapContractRow Row(string cui, string notice, string number, string date, double? value, SeapContractKind kind) =>
        new(cui, "authority", notice, number, date, value, kind, Concession: false);

    [Fact]
    public void A_later_file_replaces_a_contract_it_gives_again_with_its_revised_value_and_lots_of_one_file_add_up()
    {
        // Real case (Județul Alba, SCNA1121879, contract 25600 of 2025-08-20): 4,351,747 lei in 2025 T4, 4,298,770 in 2026 T2.
        var totals = new SeapContractTotals(MfPublicEntitiesTests.Directory(new IssueLog()));
        totals.AddFile(0,
        [
            Row("4562583", "SCNA1121879", "25600", "45889", 4_351_747, SeapContractKind.Subsequent),
            Row("4562583", "CAN9", "1", "45889", 100, SeapContractKind.Contract),
            Row("4562583", "CAN9", "1", "45889", 200, SeapContractKind.Contract),
        ], SeapContractsReader.SlashOrder.MonthFirst);
        totals.AddFile(1, [Row("4562583", "SCNA1121879", "25600", "20/08/2025", 4_298_770, SeapContractKind.Subsequent)], SeapContractsReader.SlashOrder.DayFirst);

        var observations = totals.Observations([2025], MatcherGeography.Create());

        Assert.Equal((1, 1), (totals.DuplicatesAcrossFiles, totals.Revised));
        Assert.Equal(4_298_770 + 300, CountyFixtures.Value(observations, "seap_contract_value_county_council", "RO121", "2025"));
        Assert.Equal(3, CountyFixtures.Value(observations, "seap_contracts_county_council", "RO121", "2025"));
    }

    [Fact]
    public void Counts_each_contract_once_leaves_framework_agreements_out_and_places_by_role()
    {
        var issues = new IssueLog();
        var totals = new SeapContractTotals(MfPublicEntitiesTests.Directory(new IssueLog()));
        // File 1: a framework agreement with two winners (one contract), a subsequent contract with two winners, a contract
        // of Ciugud's school and one of the county police (a national body). File 2 republishes the subsequent contract.
        totals.AddFile(0,
        [
            Row("4562516", "CAN1", "273", "05/02/2023", 4_468_746_393, SeapContractKind.FrameworkAgreement),
            Row("4562516", "CAN1", "273", "05/02/2023", 4_468_746_393, SeapContractKind.FrameworkAgreement),
            Row("4562516", "CAN1", "609", "09/21/2023", 3_445_451, SeapContractKind.Subsequent),
            Row("4562516", "CAN1", "609", "09/21/2023", 3_445_451, SeapContractKind.Subsequent),
            Row("12857518", "CAN2", "17", "45200", 1000, SeapContractKind.Contract),
            Row("4331058", "CAN3", "5", "03/01/2023", 500, SeapContractKind.Contract),
            Row("4562583", "CAN4", "8", "03/01/2023", 700, SeapContractKind.Contract),
            Row("99999999", "CAN5", "9", "03/01/2023", 300, SeapContractKind.Contract),
        ], SeapContractsReader.SlashOrder.MonthFirst);
        totals.AddFile(1, [Row("4562516", "CAN1", "609", "09/21/2023", 3_445_451, SeapContractKind.Subsequent)], SeapContractsReader.SlashOrder.MonthFirst);

        Assert.Equal((9, 2, 1), (totals.Rows, totals.DuplicatesInFile, totals.DuplicatesAcrossFiles));
        Assert.Equal(1, totals.LeftOut["framework agreement (a ceiling, not a contract)"].Count);
        Assert.Equal((3_445_451 + 1000 + 500 + 700 + 300.0, 5), totals.ByYear[2023]);

        var geography = MatcherGeography.Create();
        var observations = totals.Observations([2023], geography);
        Assert.Equal(3_446_451, CountyFixtures.Value(observations, "seap_contract_value_local", "RO_1071", "2023"));
        Assert.Equal(3_445_451, CountyFixtures.Value(observations, "seap_contract_value_town_hall", "RO_1071", "2023"));
        Assert.Equal(1000, CountyFixtures.Value(observations, "seap_contract_value_institutions", "RO_1071", "2023"));
        Assert.Equal(2, CountyFixtures.Value(observations, "seap_contracts_local", "RO_1071", "2023"));
        Assert.Equal(0, CountyFixtures.Value(observations, "seap_contract_value_local", "RO_1936", "2023"));
        Assert.Equal(3_446_451, CountyFixtures.Value(observations, "seap_contract_value_local", "RO121", "2023"));
        Assert.Equal(700, CountyFixtures.Value(observations, "seap_contract_value_county_council", "RO121", "2023"));
        Assert.Equal(0, CountyFixtures.Value(observations, "seap_contract_value_county_council", "RO322", "2023"));
        Assert.Equal(3_446_451, CountyFixtures.Value(observations, "seap_contract_value_local", "RO", "2023"));

        totals.Report(issues, [2023], "test");
        var year = Assert.Single(issues.Issues, i => i.Code == "seap.year");
        Assert.Contains("national or other body 1 (500 lei)", year.Message, StringComparison.Ordinal);
        Assert.Contains("CUI not in the MF list 1 (300 lei)", year.Message, StringComparison.Ordinal);
    }
}
