using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>Misspelt UAT names in the budget tables, matched through <see cref="LocalBudgetSpellings"/> (owner, 2026-12-14).</summary>
public class LocalBudgetSpellingsTests
{
    [Fact]
    public void Matches_a_listed_misspelling_only_within_its_county_and_reports_it()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO415", "RO", GeoLevels.Nuts3, "Vâlcea", "RO", RomanianCodes.Of(siruta: "385", nuts: "RO415", countyCode: "38")),
            new("RO424", "RO", GeoLevels.Nuts3, "Timiș", "RO", RomanianCodes.Of(siruta: "359", nuts: "RO424", countyCode: "35")),
            new("RO_171995", "RO", GeoLevels.Lau, "Păușești", "RO415", RomanianCodes.Of(siruta: "171995", lau: "RO_171995"), "comună", false),
            new("RO_172082", "RO", GeoLevels.Lau, "Păușești-Măglași", "RO415", RomanianCodes.Of(siruta: "172082", lau: "RO_172082"), "comună", false),
            new("RO_157736", "RO", GeoLevels.Lau, "Mănăștiur", "RO424", RomanianCodes.Of(siruta: "157736", lau: "RO_157736"), "comună", false),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        var valcea = geography.AtLevel(GeoLevels.Nuts3).Single(c => c.Id == "RO415");
        var timis = geography.AtLevel(GeoLevels.Nuts3).Single(c => c.Id == "RO424");
        var layout = LocalBudgetLayouts.ForYear("2025");
        var issues = new IssueLog();
        LocalBudgetRow Row(string name) => new(40, 'D', "", name, new double[layout.Columns.Count]);

        // 2025 Vâlcea "COMUNA PAUSESTI OTASAU" (the seat's name) and 2000–2006 Timiș "MANASTUR" (Mănăștiur).
        Assert.Equal("RO_171995", LocalBudgetUatMatcher.Row(geography, valcea, Row(LocalBudgetBuilder.CleanName("COMUNA PAUSESTI OTASAU")), [], [], issues, "2025 Vâlcea", layout)?.Id);
        Assert.Equal("RO_157736", LocalBudgetUatMatcher.Row(geography, timis, Row("MANASTUR"), [], [], issues, "2003 Timiș", layout)?.Id);
        Assert.Equal(2, issues.Issues.Count(i => i.Code == "geo.spelling" && i.Severity == IssueSeverity.Info));

        // Never in another county.
        Assert.Null(LocalBudgetUatMatcher.Row(geography, timis, Row("PAUSESTI OTASAU"), [], [], issues, "2025 Timiș", layout));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("PAUSESTI OTASAU", StringComparison.Ordinal));
        Assert.All(LocalBudgetSpellings.All, s => Assert.Contains("SIRUTA", s.Reason, StringComparison.Ordinal));
    }

    [Fact]
    public void Matches_old_names_of_1999_2013_to_the_one_uat_of_the_county()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO213", "RO", GeoLevels.Nuts3, "Iași", "RO", RomanianCodes.Of(siruta: "95", nuts: "RO213", countyCode: "22")),
            new("RO316", "RO", GeoLevels.Nuts3, "Călărași", "RO", RomanianCodes.Of(siruta: "51", nuts: "RO316", countyCode: "51")),
            new("RO223", "RO", GeoLevels.Nuts3, "Constanța", "RO", RomanianCodes.Of(siruta: "61", nuts: "RO223", countyCode: "13")),
            new("RO_98113", "RO", GeoLevels.Lau, "Mogoșești", "RO213", RomanianCodes.Of(siruta: "98113", lau: "RO_98113"), "comună", false),
            new("RO_98168", "RO", GeoLevels.Lau, "Mogoșești-Siret", "RO213", RomanianCodes.Of(siruta: "98168", lau: "RO_98168"), "comună", false),
            new("RO_105455", "RO", GeoLevels.Lau, "Tămădău Mare", "RO316", RomanianCodes.Of(siruta: "105455", lau: "RO_105455"), "comună", false),
            new("RO_93888", "RO", GeoLevels.Lau, "Lehliu-Gară", "RO316", RomanianCodes.Of(siruta: "93888", lau: "RO_93888"), "oraș", false),
            new("RO_60598", "RO", GeoLevels.Lau, "23 August", "RO223", RomanianCodes.Of(siruta: "60598", lau: "RO_60598"), "comună", false),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        var layout = LocalBudgetLayouts.ForYear("2005");
        var issues = new IssueLog();
        LocalBudgetRow Row(string name) => new(40, 'D', "", LocalBudgetBuilder.CleanName(name), new double[layout.Columns.Count]);
        GeoEntity County(string id) => geography.AtLevel(GeoLevels.Nuts3).Single(c => c.Id == id);

        // 2005 Iași "Mogosesti-Iasi" (not Mogoșești-Siret), Călărași "Tamadau" (Tămădău Mare, the only Tămădău), Constanța "23.AUGUST".
        Assert.Equal("RO_98113", LocalBudgetUatMatcher.Row(geography, County("RO213"), Row("Mogosesti-Iasi"), [], [], issues, "2005 Iași", layout)?.Id);
        Assert.Equal("RO_105455", LocalBudgetUatMatcher.Row(geography, County("RO316"), Row("Tamadau"), [], [], issues, "2005 Călărași", layout)?.Id);
        Assert.Equal("RO_60598", LocalBudgetUatMatcher.Row(geography, County("RO223"), Row("23.AUGUST"), [], [], issues, "2005 Constanța", layout)?.Id);
        Assert.Equal(3, issues.Issues.Count(i => i.Code == "geo.spelling" && i.Severity == IssueSeverity.Info));

        // Every spelling names its evidence, and no written name is listed twice for one UAT.
        Assert.All(LocalBudgetSpellings.All, s => Assert.Contains("SIRUTA", s.Reason, StringComparison.Ordinal));
        Assert.Equal(LocalBudgetSpellings.All.Count, LocalBudgetSpellings.All.Select(s => (s.Written, s.Siruta)).Distinct().Count());
    }

}
