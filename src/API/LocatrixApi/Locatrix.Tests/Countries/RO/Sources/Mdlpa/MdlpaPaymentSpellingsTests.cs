using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

/// <summary>Misspelt UAT names in the PNDL and PNRR payment lists, matched through <see cref="MdlpaPaymentSpellings"/> (2026-12-14).</summary>
public class MdlpaPaymentSpellingsTests
{
    [Fact]
    public void Matches_a_listed_misspelling_only_within_its_county_and_reports_each_use()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO124", "RO", GeoLevels.Nuts3, "Harghita", "RO", RomanianCodes.Of(siruta: "83", nuts: "RO124", countyCode: "19")),
            new("RO223", "RO", GeoLevels.Nuts3, "Constanța", "RO", RomanianCodes.Of(siruta: "61", nuts: "RO223", countyCode: "13")),
            new("RO413", "RO", GeoLevels.Nuts3, "Mehedinți", "RO", RomanianCodes.Of(siruta: "109", nuts: "RO413", countyCode: "25")),
            new("RO_83561", "RO", GeoLevels.Lau, "Gheorgheni", "RO124", RomanianCodes.Of(siruta: "83561", lau: "RO_83561"), "municipiu", false),
            new("RO_85626", "RO", GeoLevels.Lau, "Siculeni", "RO124", RomanianCodes.Of(siruta: "85626", lau: "RO_85626"), "comună", false),
            new("RO_60598", "RO", GeoLevels.Lau, "23 August", "RO223", RomanianCodes.Of(siruta: "60598", lau: "RO_60598"), "comună", false),
            new("RO_61372", "RO", GeoLevels.Lau, "Cogealac", "RO223", RomanianCodes.Of(siruta: "61372", lau: "RO_61372"), "comună", false),
            new("RO_109773", "RO", GeoLevels.Lau, "Drobeta-Turnu Severin", "RO413", RomanianCodes.Of(siruta: "109773", lau: "RO_109773"), "municipiu", false),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        var issues = new IssueLog();
        var ledger = new MdlpaLedger(new BuildContext(null!, geography, issues));
        GeoEntity County(string id) => geography.AtLevel(GeoLevels.Nuts3).Single(c => c.Id == id);

        // PNDL "MuGheorgheni" and "GHIORGHIENI" (Harghita), "COGEALAG" and "43700" (Constanța); PNRR "CL Turnu Severin" (Mehedinți).
        Assert.Equal("RO_83561", ledger.Place(County("RO124"), "MuGheorgheni").Uat?.Id);
        Assert.Equal("RO_83561", ledger.Place(County("RO124"), "GHIORGHIENI").Uat?.Id);
        Assert.Equal("RO_61372", ledger.Place(County("RO223"), "COGEALAG").Uat?.Id);
        Assert.Equal("RO_60598", ledger.Place(County("RO223"), "43700").Uat?.Id);
        Assert.Equal("RO_109773", ledger.Place(County("RO413"), "CL Turnu Severin").Uat?.Id);
        Assert.Equal(5, issues.Issues.Count(i => i.Code == "geo.spelling" && i.Severity == IssueSeverity.Info));
        Assert.Contains(issues.Issues, i => i.Code == "geo.spelling" && i.Message.StartsWith("'43700' (Constanța) is RO_60598 (23 August): a spreadsheet date number", StringComparison.Ordinal));

        // Never in another county; a doubtful name (a partnership's leader) is not listed and stays on no place.
        Assert.Null(ledger.Place(County("RO223"), "GHIORGHIENI").Uat);
        Assert.Null(ledger.Place(County("RO124"), "SICULENI - LIDER").Uat);
    }

    [Fact]
    public void Every_spelling_names_its_siruta_code_once()
    {
        Assert.All(MdlpaPaymentSpellings.All, s => Assert.Contains("SIRUTA", s.Reason, StringComparison.Ordinal));
        Assert.All(MdlpaPaymentSpellings.All, s => Assert.Contains(s.Siruta, s.Reason, StringComparison.Ordinal));
        Assert.Equal(MdlpaPaymentSpellings.All.Count, MdlpaPaymentSpellings.All.Select(s => s.Written).Distinct(StringComparer.Ordinal).Count());
    }
}
