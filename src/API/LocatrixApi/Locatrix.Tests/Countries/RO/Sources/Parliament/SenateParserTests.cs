using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Parliament;

/// <summary>
/// The senat.ro reader on excerpts of the real pages (Fixtures/senate, read 2026-12-05): the form (view state cut short, the
/// selects cut to the options a test needs) and the cards of Cluj's senators, legislature 2024 (the page opened) and 2020
/// (its sessions 100 and 112, posted; their birth dates replaced by 01.01.1970).
/// </summary>
public class SenateParserTests
{
    private static string Sample(string name = "senators-sample.html") => File.ReadAllText(SamplePath(name));

    private static string SamplePath(string name) => Path.Combine(AppContext.BaseDirectory, "Fixtures", "senate", name);

    private static GeographyReference Cluj() => new("RO", "TEST", "test://", [
        new GeoEntity("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
        new GeoEntity("RO114", "RO", GeoLevels.Nuts3, "Cluj", "RO", RomanianCodes.Of(nuts: "RO114")),
    ]);

    [Fact]
    public void Four_senators_of_Cluj_with_their_group_and_party_and_no_birth_date()
    {
        var senators = SenateParser.Senators(Sample());

        Assert.Equal(4, senators.Count);
        Assert.All(senators, s => Assert.Equal((13, "Cluj"), (s.ConstituencyNumber, s.ConstituencyName)));
        var first = senators.Single(s => s.Name == "ABRUDEAN Mircea");
        Assert.Equal("Grupul parlamentar al Partidului Național Liberal", first.Group);
        Assert.Equal(["Partidul Național Liberal"], first.Parties);
        Assert.Equal("7ff0cd22-7bbb-4ca8-ada1-0473697459bd", first.Id);
        Assert.DoesNotContain(senators, s => s.ToString()!.Contains("1984", StringComparison.Ordinal));
    }

    [Fact]
    public void A_page_without_cards_is_a_failure()
    {
        Assert.Throws<InvalidDataException>(() => SenateParser.Senators("<p>nothing</p>"));
    }

    [Fact]
    public async Task The_source_gives_one_senate_legislature_with_the_county_matched_and_the_senators_sorted_by_name()
    {
        var issues = new IssueLog();

        var legislatures = await new SenateRepresentationSource(TimeSpan.Zero).FetchAsync(Cluj(), new SampleStore(), issues, TestContext.Current.CancellationToken);

        var senate = Assert.Single(legislatures);
        Assert.Equal(("senate", "2024", null), (senate.Chamber, senate.Id, senate.End));
        var cluj = Assert.Single(senate.Constituencies);
        Assert.Equal(("Cluj", "RO114", 4), (cluj.Name, cluj.PlaceId, cluj.Members.Count));
        Assert.Equal(cluj.Members.Select(m => m.Name).Order(StringComparer.Create(System.Globalization.CultureInfo.GetCultureInfo("ro-RO"), ignoreCase: true)).ToList(), cluj.Members.Select(m => m.Name).ToList());
        Assert.All(cluj.Members, m => Assert.StartsWith("https://www.senat.ro/FisaSenator.aspx?ParlamentarID=", m.Url, StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Severity == IssueSeverity.Warning);
    }

    [Fact]
    public void The_form_gives_the_legislatures_and_sessions_with_their_years_and_numbers()
    {
        var page = Sample("list-2024-2020-sample.html");

        var legislatures = SenateParser.Options(page, SenateParser.LegislatureField);
        Assert.Equal([("2024", "2028", true), ("2020", "2024", false)], legislatures.Select(l => (l.StartYear, l.EndYear, l.Selected)));
        Assert.Equal("d50a3006-3247-4dd5-9e79-4173f41fe68b", legislatures[1].Value);
        Assert.Equal(123, SenateParser.Selected(page, SenateParser.SessionField)!.SessionNumber);
        Assert.Equal([112, 100], SenateParser.Options(Sample("legislature-2020-sample.html"), SenateParser.SessionField).Select(s => s.SessionNumber));
        Assert.Empty(SenateParser.Options("<p>no form</p>", SenateParser.LegislatureField));
    }

    [Fact]
    public void A_post_back_sends_what_a_browser_sends_with_the_values_asked_for()
    {
        var fields = SenateParser.PostBack(Sample("list-2024-2020-sample.html"), SenateParser.LegislatureField,
            new Dictionary<string, string> { [SenateParser.LegislatureField] = "d50a3006-3247-4dd5-9e79-4173f41fe68b" });
        var byName = fields.ToDictionary(f => f.Key, f => f.Value, StringComparer.Ordinal);

        Assert.Equal(fields.Count, byName.Count);
        Assert.Equal(SenateParser.LegislatureField, byName["__EVENTTARGET"]);
        Assert.Equal("", byName["__EVENTARGUMENT"]);
        Assert.StartsWith("d5esnfaKLUKFp2Uk6C6ki", byName["__VIEWSTATE"], StringComparison.Ordinal);
        Assert.Equal("9112B7A7", byName["__VIEWSTATEGENERATOR"]);
        Assert.Equal("d50a3006-3247-4dd5-9e79-4173f41fe68b", byName[SenateParser.LegislatureField]);
        Assert.Equal("57c604ae-19d3-4cfd-a41d-5dc055709a56", byName[SenateParser.SessionField]);
        Assert.Equal(("on", "", "0"), (byName["ctl00$B_Center$checkPoze"], byName["ctl00$B_Center$txtNumele"], byName["ctl00$B_Center$ddMonth"]));
        // Not sent: an unchecked box, a disabled select, a select without options (the site answers HTTP 500), the image buttons.
        Assert.DoesNotContain("ctl00$B_Center$checkMandate", byName.Keys);
        Assert.DoesNotContain("ctl00$B_Center$ddCamera", byName.Keys);
        Assert.DoesNotContain("ctl00$B_Center$ddColegiul", byName.Keys);
        Assert.DoesNotContain(byName.Keys, k => k.Contains("PozaSenatorLinkLabel", StringComparison.Ordinal));
        Assert.Throws<InvalidDataException>(() => SenateParser.PostBack("<p>no form</p>", SenateParser.SearchButton, new Dictionary<string, string>()));
    }

    [Fact]
    public async Task An_older_legislature_is_read_with_form_posts_session_by_session()
    {
        var raw = new FormStore();
        var issues = new IssueLog();

        var legislatures = await new SenateRepresentationSource(TimeSpan.Zero).FetchAsync(Cluj(), raw, issues, TestContext.Current.CancellationToken);

        Assert.Equal([("2024", "2024", null), ("2020", "2020", "2024")], legislatures.Select(l => (l.Id, l.Start, l.End)));
        Assert.Equal(4, legislatures[0].Constituencies.Single().Members.Count);
        var cluj = Assert.Single(legislatures[1].Constituencies);
        Assert.Equal((13, "Cluj", "RO114"), (cluj.Number, cluj.Name, cluj.PlaceId));
        // Every member listed in a session (DÎNCU only in session 100), with the party of the member's last session.
        Assert.Equal(
            [
                ("BORDEI Cristian", "Partidul \"Uniunea Salvați România”"),
                ("CIORTEA Răzvan-Iulian", "Partidul Social Democrat"),
                ("DÎNCU Vasile", "Partidul Social Democrat"),
                ("LÁSZLÓ Attila", "Uniunea Democrată Maghiară din România"),
                ("OROS Nechita-Adrian", null),
            ],
            cluj.Members.Select(m => (m.Name, m.PartyNow)));
        Assert.All(cluj.Members, m => Assert.Equal(("", null, null), (m.PartyAtElection, m.Group, m.Counters)));
        Assert.All(cluj.Members, m => Assert.StartsWith("https://www.senat.ro/FisaSenator.aspx?ParlamentarID=", m.Url, StringComparison.Ordinal));
        Assert.DoesNotContain(legislatures.SelectMany(l => l.Constituencies).SelectMany(c => c.Members), m => m.ToString()!.Contains("1970", StringComparison.Ordinal));

        // The legislature's post-back, then one filter post per session; the page opened is not posted again.
        Assert.Equal(
            [
                (SenateParser.LegislatureField, "57c604ae-19d3-4cfd-a41d-5dc055709a56"),
                (SenateParser.SearchButton, "11dba717-bcd8-4543-b861-3dd17a2b1830"),
                (SenateParser.SearchButton, "0751ef50-9fb8-4d8c-be87-fb7468638707"),
            ],
            raw.Posts.Select(p => (p["__EVENTTARGET"], p[SenateParser.SessionField])));
        Assert.All(raw.Posts, p => Assert.Equal("d50a3006-3247-4dd5-9e79-4173f41fe68b", p[SenateParser.LegislatureField]));
        Assert.Contains(issues.Issues, i => i.Code == "representation.legislature" && i.Message.StartsWith("Senate 2020-2024: 5 senators listed over 2 sessions", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Severity != IssueSeverity.Info);
    }

    [Fact]
    public async Task An_answer_that_is_not_the_list_asked_for_is_dropped_with_the_page_posted()
    {
        var raw = new FormStore(wrongAnswer: true);

        var error = await Assert.ThrowsAsync<InvalidDataException>(() =>
            new SenateRepresentationSource(TimeSpan.Zero).FetchAsync(Cluj(), raw, new IssueLog(), TestContext.Current.CancellationToken));

        Assert.Contains("legislature 2020-2024", error.Message, StringComparison.Ordinal);
        Assert.Equal(2, raw.Written.Count);
        Assert.All(raw.Written, path => Assert.False(File.Exists(path)));
        Assert.All(raw.Written, path => Assert.False(File.Exists(Path.ChangeExtension(path, ".json"))));
    }

    [Fact]
    public void A_member_under_two_parties_in_the_last_session_keeps_the_one_joined()
    {
        var legislature = new SenateOption("x", "2008-2012", false);
        SenateCard Card(params string[] parties) => new("id-1", "RASALIU Marian-Iulian", 13, "Cluj", null, parties);
        var issues = new IssueLog();

        var built = SenateRepresentationSource.Build(Cluj(), legislature, false,
            [(66, [Card("Partidul Democrat Liberal")]), (74, [Card("Partidul Democrat Liberal", "Partidul Social Democrat")])], issues);
        var both = SenateRepresentationSource.Build(Cluj(), legislature, false, [(74, [Card("A", "B")])], issues);

        Assert.Equal("Partidul Social Democrat", built.Constituencies[0].Members[0].PartyNow);
        Assert.Equal("A / B", both.Constituencies[0].Members[0].PartyNow);
        Assert.Single(issues.Issues, i => i.Code == "representation.two_parties");
    }

    /// <summary>senat.ro from the excerpts: the page opened, the 2020 post-back, the sessions' lists (by the session posted).</summary>
    private sealed class FormStore(bool wrongAnswer = false) : IRawStore
    {
        public List<Dictionary<string, string>> Posts { get; } = [];

        public List<string> Written { get; } = [];

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => Serve("list-2024-2020-sample.html", url);

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile> PostFormAsync(string sourceId, string url, IReadOnlyList<KeyValuePair<string, string>> fields, CancellationToken ct)
        {
            var post = fields.ToDictionary(f => f.Key, f => f.Value, StringComparer.Ordinal);
            Posts.Add(post);
            return Serve(post["__EVENTTARGET"] == SenateParser.LegislatureField
                ? wrongAnswer ? "list-2024-2020-sample.html" : "legislature-2020-sample.html"
                : post[SenateParser.SessionField] == "11dba717-bcd8-4543-b861-3dd17a2b1830" ? "session-2020-100-sample.html" : "session-2020-112-sample.html", url);
        }

        /// <summary>A copy in a temporary file with its metadata, as the raw store's cache holds it (the source may delete it).</summary>
        private Task<RawFile> Serve(string sample, string url)
        {
            var path = Path.Combine(Path.GetTempPath(), $"senate-test-{Guid.NewGuid():N}.bin");
            File.Copy(SamplePath(sample), path);
            File.WriteAllText(Path.ChangeExtension(path, ".json"), "{}");
            Written.Add(path);
            return Task.FromResult(new RawFile(url, path, "00", DateTimeOffset.UnixEpoch, FromCache: true));
        }
    }

    private sealed class SampleStore : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) =>
            Task.FromResult(new RawFile(url, Path.Combine(AppContext.BaseDirectory, "Fixtures", "senate", "senators-sample.html"), "00", DateTimeOffset.UtcNow, true));

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }
}
