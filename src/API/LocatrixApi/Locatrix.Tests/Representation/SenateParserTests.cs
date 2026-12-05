using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Representation;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Representation;

/// <summary>The senat.ro reader on the cards of Cluj's senators (legislature 2024, read 2026-12-05, Fixtures/senate).</summary>
public class SenateParserTests
{
    private static string Sample() => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "senate", "senators-sample.html"));

    [Fact]
    public void Four_senators_of_Cluj_with_their_group_and_party_and_no_birth_date()
    {
        var senators = SenateParser.Senators(Sample());

        Assert.Equal(4, senators.Count);
        Assert.All(senators, s => Assert.Equal((13, "Cluj"), (s.ConstituencyNumber, s.ConstituencyName)));
        var first = senators.Single(s => s.Name == "ABRUDEAN Mircea");
        Assert.Equal("Grupul parlamentar al Partidului Național Liberal", first.Group);
        Assert.Equal("Partidul Național Liberal", first.Party);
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
        var geography = new GeographyReference("RO", "TEST", "test://", [
            new GeoEntity("RO", "RO", GeoLevels.Country, "Romania", null, new GeoCodes(Nuts: "RO")),
            new GeoEntity("RO114", "RO", GeoLevels.Nuts3, "Cluj", "RO", new GeoCodes(Nuts: "RO114")),
        ]);
        var issues = new IssueLog();

        var legislatures = await new SenateRepresentationSource().FetchAsync(geography, new SampleStore(), issues, TestContext.Current.CancellationToken);

        var senate = Assert.Single(legislatures);
        Assert.Equal(("senate", "2024", null), (senate.Chamber, senate.Id, senate.End));
        var cluj = Assert.Single(senate.Constituencies);
        Assert.Equal(("Cluj", "RO114", 4), (cluj.Name, cluj.PlaceId, cluj.Members.Count));
        Assert.Equal(cluj.Members.Select(m => m.Name).Order(StringComparer.Create(System.Globalization.CultureInfo.GetCultureInfo("ro-RO"), ignoreCase: true)).ToList(), cluj.Members.Select(m => m.Name).ToList());
        Assert.All(cluj.Members, m => Assert.StartsWith("https://www.senat.ro/FisaSenator.aspx?ParlamentarID=", m.Url, StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Severity == IssueSeverity.Warning);
    }

    private sealed class SampleStore : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) =>
            Task.FromResult(new RawFile(url, Path.Combine(AppContext.BaseDirectory, "Fixtures", "senate", "senators-sample.html"), "00", DateTimeOffset.UtcNow, true));

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }
}
