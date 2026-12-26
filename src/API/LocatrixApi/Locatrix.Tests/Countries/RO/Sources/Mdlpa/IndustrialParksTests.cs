using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.Domain.Build;
using Locatrix.Domain.Items;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

public class IndustrialParksTests
{
    // The header and row forms of the list of October 2024 (read 2026-12-26), with places of the test geography.
    private const string Sheet = """
        Situaţia parcurilor industriale||||||
        Nr. Crt.|Denumire Parc/Localizare|Cadrul Legal|Situatia actuala a parcului|Societatea Administrator/Adresa|Persoana de Contact|Telefon /Fax/ Email|Suprafata   (HA)
        1|Parcul Industrial Aiud , loc. Aiud, jud. Alba|Ordin|Operaţional|SECRET|SECRET|SECRET|6.17
        2|Parc Industrial Aiud 2 (Municipiul Aiud, Județul Alba)|Ordin|Green field|SECRET|SECRET|SECRET|10.5
        3|Parcul Industrial Sema – Sector 6, Bucureşti|Ordin|Operational|SECRET|SECRET|SECRET|16.93
        4|Parcul Industrial Fără Loc|Ordin|Operational|SECRET|SECRET|SECRET|1
        |||||||
        TOTAL SUPRAFATA|||||||34.6
        """;

    [Theory]
    [InlineData("Parcul Industrial Jibou, loc. Jibou jud.Salaj", "Parcul Industrial Jibou", "Jibou", "Salaj")]
    [InlineData("Parcul Industrial Prahova, loc. Valenii de Munte jud.Prahova", "Parcul Industrial Prahova", "Valenii de Munte", "Prahova")]
    [InlineData("Parcul Industrial Dibo , sat Negoieşti, comuna Brazi, jud. Prahova", "Parcul Industrial Dibo", "Brazi", "Prahova")]
    [InlineData("Parc Industrial Valea Terovei - Reșița, mun Reșița, județul Caraș-Severin", "Parc Industrial Valea Terovei - Reșița", "Reșița", "Caraș-Severin")]
    [InlineData("Parc Industrial Garoafa 1 (comuna Garoafa, Județul Vrancea)", "Parc Industrial Garoafa 1", "Garoafa", "Vrancea")]
    [InlineData("Parcul Industrial Mureş, jud. Mureş", "Parcul Industrial Mureş", null, "Mureş")]
    public void Reads_a_park_s_name_place_and_county(string cell, string name, string? place, string county) =>
        Assert.Equal(new IndustrialParksBuilder.ParkName(name, place, county), IndustrialParksBuilder.ReadName(cell));

    [Fact]
    public void Counts_parks_working_parks_and_hectares_with_a_record_per_park()
    {
        var context = CountyFixtures.Context();
        var items = new List<ItemEntry>();

        var observations = IndustrialParksBuilder.ReadSheet(CountyFixtures.Rows(Sheet), "2024", context, items);

        double? Value(string indicator, string geo) => CountyFixtures.Value(observations, indicator, geo, "2024");
        Assert.Equal(2, Value("industrial_parks", "RO_1213"));
        Assert.Equal(1, Value("industrial_parks_working", "RO_1213"));
        Assert.Equal(16.67, Value("industrial_parks_area", "RO121"));
        Assert.Equal(1, Value("industrial_parks", "RO_179132"));
        Assert.Equal(3, Value("industrial_parks", "RO"));
        Assert.Equal(["Parcul Industrial Aiud", "Parc Industrial Aiud 2"], Assert.Single(items, i => i.Indicator == "industrial_parks" && i.Place == "RO_1213").Items.Select(i => i.Name));
        Assert.Equal("Green field", Assert.Single(items, i => i.Indicator == "industrial_parks" && i.Place == "RO_1213").Items[1].Fields![ItemFields.Status]);
        Assert.DoesNotContain(items.SelectMany(i => i.Items), i => i.Name!.Contains("SECRET", StringComparison.Ordinal) || i.Fields!.Values.Contains("SECRET"));
    }

    [Fact]
    public void Reports_a_park_without_a_place_and_keeps_the_list_s_total_as_a_check()
    {
        var context = CountyFixtures.Context();
        IndustrialParksBuilder.ReadSheet(CountyFixtures.Rows(Sheet), "2024", context);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("Fără Loc", StringComparison.Ordinal));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange);

        var other = CountyFixtures.Context();
        IndustrialParksBuilder.ReadSheet(CountyFixtures.Rows(Sheet.Replace("34.6", "99", StringComparison.Ordinal)), "2024", other);
        Assert.Contains(other.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("99 ha", StringComparison.Ordinal));
    }
}
