using Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;
using Locatrix.Domain.Representation;

namespace Locatrix.Tests.Countries.RO.Sources.Parliament;

/// <summary>
/// The cdep.ro readers on excerpts of the real pages (read 2026-12-04, Fixtures/cdep): the constituency menu, a
/// constituency page (Cluj, legislature 2024) and the group and counters boxes of two member pages.
/// </summary>
public class CdepParserTests
{
    internal static string Sample(string name) => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "cdep", name));

    [Fact]
    public void The_menu_keeps_the_sites_ids_apart_from_the_numbers()
    {
        var menu = CdepParser.Menu(Sample("menu-2024-sample.html"));

        Assert.Equal([(24, 24, "IAȘI"), (42, 25, "ILFOV"), (41, 42, "BUCUREȘTI"), (43, 43, "DIASPORA")],
            menu.Select(l => (l.Cir, l.Number, l.Name)));
    }

    [Fact]
    public void A_constituency_page_lists_the_members_with_party_at_election_and_now()
    {
        var page = CdepParser.Constituency(Sample("constituency-2024-cluj-sample.html"));

        Assert.Equal(((int?)13, "CLUJ", "2024", null), (page.Number, page.Name, page.LegislatureStart, page.LegislatureEnd));
        Assert.Equal(10, page.Members.Count);
        var first = page.Members[0];
        Assert.Equal((38, "Bruynseels Ramona-Ioana", "AUR", (string?)null), (first.MemberId, first.Name, first.PartyAtElection, first.PartyNow));
        Assert.Equal("https://www.cdep.ro/ords/pls/parlam/structura2015.mp?idm=38&cam=2&leg=2024", first.Url);
        var last = page.Members[^1];
        Assert.Equal(("Simu Aurora-Tasica", "POT", "Fără adez."), (last.Name, last.PartyAtElection, last.PartyNow));
        Assert.Equal("Coleșa Ilie-Alin", page.Members[3].Name);
    }

    [Fact]
    public void The_diaspora_page_has_no_number_in_its_heading()
    {
        var page = CdepParser.Constituency(Sample("constituency-2024-cluj-sample.html")
            .Replace("nr.13 - CLUJ", "pentru cetăţenii români cu domiciliul în afara ţării", StringComparison.Ordinal));

        Assert.Null(page.Number);
        Assert.StartsWith("pentru cetățenii", page.Name, StringComparison.Ordinal);
    }

    [Fact]
    public void A_page_without_the_expected_layout_is_a_failure_not_an_empty_constituency()
    {
        Assert.Throws<InvalidDataException>(() => CdepParser.Constituency("<html><body>maintenance</body></html>"));
    }

    [Fact]
    public void A_member_page_gives_the_group_and_the_counters_it_states()
    {
        var current = CdepParser.Member(Sample("member-2024-group-sample.html") + Sample("member-2024-counters-sample.html"));
        Assert.Equal("Grupul parlamentar al Partidului Național Liberal", current.Group);
        Assert.Equal(new MemberCounters(50, 76, 22, 23, 1), current.Counters);

        var older = CdepParser.Member(Sample("member-2020-group-sample.html") + Sample("member-2020-counters-sample.html"));
        Assert.Equal("Grupul parlamentar AUR", older.Group);
        Assert.Equal(new MemberCounters(54, 146, 1, 120, 1), older.Counters);
    }

    [Fact]
    public void A_counter_the_page_does_not_state_is_null_and_a_page_without_the_block_has_none()
    {
        var some = CdepParser.Member("<h4>Activitatea parlamentară în cifre:</h4>\n<p>Luări de cuvânt: <a href=\"x\">la 3 puncte de sumar</a> (în 2 şedinţe)<br>Moţiuni: 2<br></p>");
        Assert.Equal(new MemberCounters(3, null, null, null, 2), some.Counters);

        Assert.Null(CdepParser.Member("<p>nothing</p>").Counters);
        Assert.Null(CdepParser.Member("<p>nothing</p>").Group);
    }

    [Fact]
    public void The_alphabetical_list_gives_the_constituency_or_none_for_a_national_minority_member()
    {
        var rows = CdepParser.Alphabetical(Sample("alphabetical-2024-sample.html"));

        Assert.Equal(["DIASPORA", "BUZĂU", null], rows.Select(r => r.ConstituencyName));
        Assert.Equal("Minoritati", rows[2].Group);
        Assert.Equal("Amet Varol", rows[2].Name);
        Assert.Equal(6, rows[2].MemberId);
        Assert.Equal(["AA", "AB", "AC"], CdepParser.Letters(Sample("alphabetical-2024-sample.html")));
    }

    [Fact]
    public void A_minority_members_page_gives_the_organisation_and_the_group()
    {
        var page = CdepParser.Member(Sample("member-2024-minority-sample.html"));

        Assert.Equal("Uniunea Democrată a Tătarilor Turco-Musulmani din România", page.Organisation);
        Assert.Equal("Grupul parlamentar al minorităților naționale", page.Group);
    }

    [Fact]
    public void A_members_party_history_gives_the_party_now_and_no_election_party_when_the_first_entry_starts_later()
    {
        var page = CdepParser.Member(Sample("member-2016-parties-sample.html"));

        Assert.Equal("Partidul Național Liberal", page.LastParty);
        Assert.Null(page.ElectionParty);
    }
}
