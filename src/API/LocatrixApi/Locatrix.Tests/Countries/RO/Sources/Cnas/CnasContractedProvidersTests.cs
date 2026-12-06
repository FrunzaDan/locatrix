using Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Cnas;

public class CnasContractedProvidersTests
{
    // Real rows of "Contracte farmacii 31.03.2024" (CNAS, read 2026-12-04): one row per contract kind (FPS, FRM), so a
    // pharmacy company appears twice per house; the house's code and name.
    private const string Pharmacies2024 = """
        Numar contract|Cod fiscal furnizor|Cod furnizor|Nume furnizor|Prefix tip contract|Nume tip contract|Cod CAS|Nume CAS
        FP0229/2022|10077788|10077788|HELP FARM|FPS|Contract Farmacii - PNS|CAS-B|CAS M Bucuresti
        F0229/2023|10077788|10077788|HELP FARM|FRM|Contract Farmacii|CAS-B|CAS M Bucuresti
        CF 946|10110477|10110477|VILEUS MED COM|FPS|Contract Farmacii - PNS|CAS-AB|CAS Alba
        767|10110477|10110477|VILEUS MED COM|FRM|Contract Farmacii|CAS-AB|CAS Alba
        FP0274/2022|10115962|10115962|FARMACIA IANCULUI 57 SRL|FPS|Contract Farmacii - PNS|CAS-B|CAS M Bucuresti
        F0274/2023|10115962|10115962|FARMACIA IANCULUI 57 SRL|FRM|Contract Farmacii|CAS-B|CAS M Bucuresti
        022P|10442867|10442867|SC ROGEOFARM PLUS SRL|FPS|Contract Farmacii - PNS|CAS-CS|CAS  Caras Severin
        022F|10442867|10442867|SC ROGEOFARM PLUS SRL|FRM|Contract Farmacii|CAS-CS|CAS  Caras Severin
        """;

    [Fact]
    public void Counts_each_provider_once_per_house_by_fiscal_code()
    {
        var context = CountyFixtures.Context();

        var list = CnasContractedProvidersBuilder.ReadList(CountyFixtures.Rows(Pharmacies2024), "2024 providers_pharmacies", context);

        Assert.Equal(2, list.ByCounty["RO321"].Count);
        Assert.Single(list.ByCounty["RO121"]);
        Assert.Single(list.ByCounty["RO422"]);
        Assert.Equal(8, context.RowsRead);
        Assert.DoesNotContain(context.Issues.Issues, i => i.Severity == IssueSeverity.Warning);
    }

    [Fact]
    public void Reports_an_unknown_house_and_a_house_named_after_another_county()
    {
        var context = CountyFixtures.Context();
        const string rows = """

            Numar contract|Cod fiscal furnizor|Tip furnizor|Nume furnizor|Cod CAS|Nume CAS
            CS 407|43769319|Spital|AMETHYST RADIOTERAPIA ALBA IULIA S.R.L|CAS-AB|CAS Caras Severin
            1|1|Spital|X|CAS-AOPSNAJ|CAS AOPSNAJ
            """;

        var list = CnasContractedProvidersBuilder.ReadList(CountyFixtures.Rows(rows), "2026 providers_hospitals", context);

        Assert.Single(list.ByCounty["RO121"]);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("CAS-AOPSNAJ", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.SourceSchemaChanged);
    }

    [Theory]
    [InlineData("Contracte SPITAL 31.03.2026.xls", "providers_hospitals")]
    [InlineData("Contracte CLIN  la 31.03.2025.xls", "providers_clinical_outpatient")]
    [InlineData("Contracte ambulatoriu clinic 31.03.2024", "providers_clinical_outpatient")]
    [InlineData("Contracte ambulante 31.03.2024", "providers_ambulance")]
    [InlineData("Contracte ingrijiri la domiciliu 31.03.2024", "providers_home_care")]
    [InlineData("Contracte INGRIJIRI  la 31.03.2025.xls", "providers_home_care")]
    [InlineData("Contracte MF 31.03.2026.xls", "providers_primary_care")]
    [InlineData("Contracte Recuperare sanatorii 31.03.2024", "providers_rehabilitation")]
    [InlineData("Contracte Sanatorii Preventorii 31.03.2024", "providers_sanatoria")]
    [InlineData("Contracte PNS 31.03.2026.xls", "providers_national_programmes")]
    [InlineData("Contract Farmacii.xls", null)]
    [InlineData("Contracte FURNIZORI DIALIZA 31.03.2026.xls", null)]
    public void Reads_the_type_of_a_list(string name, string? expected) =>
        Assert.Equal(expected, CnasContractedProvidersBuilder.TypeOf(name)?.Id);

    [Theory]
    [InlineData("Contracte SPITAL 31.03.2026.xls", "2026-03-31")]
    [InlineData("contracte-farm-la-31.03.2025.xls", "2025-03-31")]
    [InlineData("Medicina Primara.xls", null)]
    public void Reads_the_date_of_a_list(string name, string? expected) =>
        Assert.Equal(expected, CnasContractedProvidersBuilder.DateOf(name)?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture));

    [Fact]
    public void Knows_a_house_for_every_county()
    {
        Assert.Equal(42, CnasContractedProvidersBuilder.Houses.Count);
        Assert.Equal(42, CnasContractedProvidersBuilder.Houses.Values.Distinct(StringComparer.Ordinal).Count());
    }
}
