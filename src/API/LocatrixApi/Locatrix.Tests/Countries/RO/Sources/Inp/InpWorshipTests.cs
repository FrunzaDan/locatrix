using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Inp;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Inp;

public class InpWorshipTests
{
    // Real rows of "INP-Lacase-2014-02-20.csv" (data.gov.ro, read 2026-12-04), 36 fields each: the header, a Bucharest sector
    // (locality 179141), the Hurezi monastery church (no SIRUTA code; its long description cut), Aiud (1222), Alba Iulia (1026) and
    // Bărăbanț (1035, part of Alba Iulia). Two rows are changed on purpose: Aiud's with the unknown code 999999, and a short one.
    // The Hurezi name has bare quotation marks, which a quoting CSV reader would choke on.
    private const string Csv = """
        identificatorul înregistrării|codul SIRUTA al localității|codul LMI al clădirii|județul|unitatea administrativă|localitatea|sectorul/codul poștal|tipul arterei|numele arterei|numărul|extensia numărului|tipul (română)|tipul (engleză)|tipul (franceză)|cultul (română)|cultul (engleză)|cultul (franceză)|denumirea (română)|denumirea (engleză)|denumirea (franceză)|datarea|stilul arhitectural|utilizarea curentă|utilizarea anterioară|regimul juridic|parohia|protopopiatul|(arhi)episcopia|mitropolia|patriarhia|descrierea|note|starea de conservare|longitudine|latitudine|data ultimei modificări
        31880|179141||București|Municipiul București|București Sectorul 1|1|||||Geamie|||musulman|Moslem|musulman||||1960||||privat|||Muftiatul Cultului Musulman din România, Constanța|Cultul Musulman din România||||bună|26,09496|44,40457|20.11.2003 17:45:36
        2360||VL-II-a-A-09898|VL||ROMÂNII DE JOS, oraș HOREZU|245800|||||Biserică|Church||ortodox|Orthodox|orthodoxe|Biserica "Adormirea Maicii Domnului" Bolniței|||1699||||privat|Parohia Mănăstirii Hurezi||Episcopia Râmnicului|Mitropolia Olteniei|Patriarhia Română|||mediocră|||10.05.2010 16:42:27
        31921|1222||Alba|Municipiul Aiud|Aiud||||||Biserică|Church||unitarian|Unitarian|unitarien||||1929||||privat|||Consistoriul Bisericii Unitariene|Biserica Unitariană din România||||bună|||21.11.2003 15:17:53
        26483|1026||Alba|Municipiul Alba Iulia|Alba Iulia||str.|Avântului|||Casă de rugăciune|||baptist|Baptist|baptisme||||1992||||privat|||Comunitatea Bisericilor Creștine Baptiste Sibiu|Cultul Creștin Baptist din România|||||||19.01.2004 17:09:42
        35546|1035|AB-II-m-A-00183|Alba|Municipiul Alba Iulia|Bărăbanț||||||Biserică|Church||romano-catolic|Roman-Catholic|roman-catholique||||1302, cu modif. ulterioare - sec. XVII|||||Parohia Bărăbanț|Protopopiat Alba|Arhiepiscopia Romano-Catolică Alba-Iulia|Biserica Romano-Catolică din România|||||||20.06.2011 12:20:47
        31921|999999||Alba|Municipiul Aiud|Aiud||||||Biserică|Church||unitarian|Unitarian|unitarien||||1929||||privat|||Consistoriul Bisericii Unitariene|Biserica Unitariană din România||||bună|||21.11.2003 15:17:53
        37377|1222||Alba|Municipiul Aiud|Aiud|407364|||short row
        """;

    [Fact]
    public void Reads_record_and_siruta_without_quoting_and_reports_a_short_row()
    {
        var issues = new IssueLog();

        var rows = InpWorshipBuilder.Parse(Csv, issues, "test://csv");

        Assert.Equal(6, rows.Count);
        Assert.Equal(new InpWorshipRow("31880", "179141"), rows[0]);
        Assert.Equal(new InpWorshipRow("2360", ""), rows[1]);
        var warning = Assert.Single(issues.Issues, i => i.Code == IssueCodes.SourceSchemaChanged);
        Assert.Contains("1 rows do not have the header's 36 fields", warning.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Throws_when_the_siruta_column_is_missing()
    {
        Assert.Throws<InvalidDataException>(() => InpWorshipBuilder.Parse("a|b\n1|2", new IssueLog()));
    }

    [Fact]
    public void Counts_rows_per_uat_through_their_locality_and_reports_rows_without_or_with_unknown_codes()
    {
        var issues = new IssueLog();
        var context = new BuildContext(null!, TestGeography.Create(), issues);
        var rows = InpWorshipBuilder.Parse(Csv, new IssueLog());

        var counts = InpWorshipBuilder.Place(rows, context);

        Assert.Equal(1, counts["RO_179132"]);
        Assert.Equal(1, counts["RO_1213"]);
        Assert.Equal(2, counts["RO_1017"]);
        Assert.Equal(3, counts.Count);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.StartsWith("1 of 6 rows have no SIRUTA code", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("999999 (1)", StringComparison.Ordinal));
    }
}
