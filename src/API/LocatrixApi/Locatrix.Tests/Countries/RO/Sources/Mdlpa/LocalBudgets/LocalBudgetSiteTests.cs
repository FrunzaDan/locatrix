using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>The years read from the Ministry's own page (2015–2023, wave 20b) and their sheet quirks.</summary>
public class LocalBudgetSiteTests
{
    // Two entries of the Ministry's page "Venituri și cheltuieli UAT" (http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html,
    // read 2026-12-06), ISO-8859 with HTML entities, plus a menu link and the same year linked twice.
    private const string SitePage = """
        <li><a href="sit_ven_si_chelt_uat.html">Venituri &#351;i cheltuieli UAT</a></li>
        <li><a href="http://www.dpfbl.mdrap.ro/venituri_si_cheltuieli_uat/centra2023.xlsx" target="_blank" title="Situa&#355;ia veniturilor &#351;i cheltuielilor - Anul 2023 - lei RON">Situa&#355;ia veniturilor &#351;i cheltuielilor - <strong>Anul 2023</strong> - lei RON</a></li>
        <li><a href="http://www.dpfbl.mdrap.ro/venituri_si_cheltuieli_uat/Venituri_si_cheltuieli_uat_anul_2015_(anexa_24).xlsx">Situa&#355;ia veniturilor &#351;i cheltuielilor
            - Anul 2015 - lei RON</a></li>
        <li><a href="venituri_si_cheltuieli_uat/Venituri_si_cheltuieli_uat_anul_2004_(anexa7).xls">Situa&#355;ia veniturilor &#351;i cheltuielilor - Anul 2004 - lei ROL</a></li>
        <li><a href="venituri_si_cheltuieli_uat/copie.xlsx">Situa&#355;ia veniturilor &#351;i cheltuielilor - Anul 2023 - lei RON</a></li>
        """;

    [Fact]
    public void Leaves_out_the_working_columns_inserted_in_a_summary_table()
    {
        // 2023 "total TARA" (dpfbl.mdrap.ro centra2023.xlsx, read 2026-12-06), rows 11–15, first five columns: the Ministry's
        // check columns "verificare" and "totaluri calculate de mine pe fiecare judet" sit between columns 1 and 2.
        var sheet = new Worksheet("total TARA", Rows("""
            ||(col.2+5+...+14)|verificare|totaluri calculate de mine pe fiecare judet|TOTAL
            ||00.01.02|||49.90
            ||1|||2
            TOTAL||108321675382|||56910914110
            1|Alba|2036426036|0|2036426036|797959788
            """));

        var (kept, dropped) = LocalBudgetReader.WithoutWorkingColumns(sheet);

        Assert.Equal(["verificare", "totaluri calculate de mine pe fiecare judet"], dropped);
        Assert.Equal(["1", "Alba", "2036426036", "797959788"], kept.Rows[4]);

        // A table numbered without gaps is returned as it is.
        var plain = new Worksheet("total CJ", Rows("||00.01.02|49.90", "||1|2", "1|Alba|365329906|109320977"));
        Assert.Empty(LocalBudgetReader.WithoutWorkingColumns(plain).Dropped);
    }

    [Fact]
    public void Finds_the_yearly_workbooks_on_the_Ministrys_page()
    {
        var links = LocalBudgetSource.SiteLinks(SitePage, "http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html");

        Assert.Equal(["2004", "2015", "2023"], links.Select(l => l.Year));
        Assert.Equal("Situaţia veniturilor şi cheltuielilor - Anul 2015 - lei RON", links[1].Name);
        Assert.Equal("http://www.dpfbl.mdrap.ro/venituri_si_cheltuieli_uat/Venituri_si_cheltuieli_uat_anul_2004_(anexa7).xls", links[0].Url);
        Assert.Equal("http://www.dpfbl.mdrap.ro/venituri_si_cheltuieli_uat/centra2023.xlsx", links[2].Url);
        Assert.Empty(LocalBudgetSource.SiteLinks("<p>no links</p>", "http://www.dpfbl.mdrap.ro/"));
    }

    private static List<string[]> Rows(params string[] blocks) =>
        blocks.SelectMany(b => b.Split('\n')).Select(l => l.Length == 0 ? [] : l.Split('|')).ToList();
}
