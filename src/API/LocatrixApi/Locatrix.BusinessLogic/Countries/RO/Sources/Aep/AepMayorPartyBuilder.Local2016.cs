using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
/// <summary>One mayor of AEP's 2016 list of mandates: the ballot ("PRIMARI" or "PRIMAR GENERAL"), where, and the party only.</summary>
public sealed record AepMayor2016(string Ballot, string County, string Siruta, string Circumscription, string Party);

/// <summary>The 2016 mandates lists: the mayors, their UATs and the rounds run again.</summary>
public sealed partial class AepMayorPartyBuilder
{
    /// <summary>Reads one 2016 mandates file of a package (its licence checked) and adds its URL to <paramref name="urls"/>.</summary>
    private static async Task<List<AepMayor2016>> Mayors2016FileAsync(CkanClient ckan, string packageId, string fileName, BuildContext context, List<string> urls, CancellationToken ct)
    {
        var package = await ckan.PackageShowAsync(packageId, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var url = package.Resources.Select(r => r.Url).FirstOrDefault(u => Uri.UnescapeDataString(u).EndsWith("/" + fileName, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{packageId} has no resource '{fileName}'.");
        url = url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ? "https://" + url["http://".Length..] : url;
        var file = await context.Raw.GetAsync(SourceRegistry.AepOgl.Id, url, ct);
        urls.Add(url);
        return Mayors2016(AepTurnout.Rows(file.OpenRead, xls: false), fileName);
    }

    /// <summary>
    /// The mayors of a 2016 mandates file ("Lista competitorilor care au obtinut mandate", exportmandate.csv): the rows of
    /// the mayor ("PRIMARI") and general-mayor ("PRIMAR GENERAL") ballots with a mandate. The party is "Competitor", or
    /// "independent" when "TipCompetitor" is "Candidat Independent" (then "Competitor" is the candidate's name and is not
    /// read); "CandidaturaPersoana" (the candidate) is never read. Public for tests.
    /// </summary>
    public static List<AepMayor2016> Mayors2016(IEnumerable<string[]> rows, string fileName)
    {
        ArgumentNullException.ThrowIfNull(rows);
        using var enumerator = rows.GetEnumerator();
        if (!enumerator.MoveNext())
        {
            throw new InvalidDataException($"The 2016 mandates file {fileName} is empty.");
        }

        var header = enumerator.Current.Select(h => NameNormalizer.Key(h)).ToArray();
        int Col(string name) => Array.IndexOf(header, NameNormalizer.Key(name)) is var i and >= 0 ? i : throw new InvalidDataException($"The 2016 mandates file {fileName} has no column '{name}'.");
        int ballot = Col("Alegeri"), county = Col("NumeJudet"), circ = Col("Localitate"), siruta = Col("Siruta"), type = Col("TipCompetitor"),
            competitor = Col("Competitor"), mandates = Col("NumarMandate");
        var mayors = new List<AepMayor2016>();
        foreach (var row in Enumerate(enumerator))
        {
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            var kind = NameNormalizer.Key(Cell(ballot));
            if (kind is not ("PRIMARI" or "PRIMAR GENERAL") || !Numbers.TryParseFinite(Cell(mandates), out var won) || won < 1)
            {
                continue;
            }

            var party = NameNormalizer.Key(Cell(type)) == "CANDIDAT INDEPENDENT" ? Independent : Cell(competitor);
            mayors.Add(new AepMayor2016(kind, Cell(county), Cell(siruta), Cell(circ), party));
        }

        return mayors;
    }

    /// <summary>
    /// The elected mayor's party per UAT in 2016: a mayor by the UAT's SIRUTA code (a Bucharest sector's mayor is counted and
    /// not shown), else by the circumscription's name within its county (<see cref="AepTurnout.MatchUatName"/>); the general
    /// mayor of a county that is one UAT (Bucharest) is that UAT's. Unmatched mayors are reported. Public for tests.
    /// </summary>
    public static Dictionary<string, string> Winners2016(IReadOnlyList<AepMayor2016> mayors, BuildContext context, UatLocalities? localities = null)
    {
        ArgumentNullException.ThrowIfNull(mayors);
        ArgumentNullException.ThrowIfNull(context);
        var winners = new Dictionary<string, string>(StringComparer.Ordinal);
        var sectors = 0;
        foreach (var mayor in mayors)
        {
            var uat = Uat2016(mayor, context, localities, ref sectors);
            if (uat is null)
            {
                continue;
            }

            if (!winners.TryAdd(uat.Id, mayor.Party))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"2016: two elected mayors for {uat.Id} ({uat.Name}); the first is kept.", uat.Id);
            }
        }

        if (sectors > 0)
        {
            context.Issues.Info("source.sector_mayors", $"2016: {sectors} sector mayors (Bucharest's sectors, not UATs) are not shown.", "2016");
        }

        context.Issues.Info("source.national_total", string.Create(CultureInfo.InvariantCulture,
            $"2016: AEP's list of mandates gives {mayors.Count(m => m.Ballot == "PRIMARI"):N0} mayors and {mayors.Count(m => m.Ballot == "PRIMAR GENERAL")} general mayor; {sectors} are sector mayors; {winners.Count:N0} UATs have an elected mayor here."), "2016");
        return winners;
    }

    /// <summary>The UAT of a 2016 mayor; null for a sector mayor (counted) or a mayor that matches no UAT (reported).</summary>
    private static GeoEntity? Uat2016(AepMayor2016 mayor, BuildContext context, UatLocalities? localities, ref int sectors)
    {
        var countyEntity = context.Geography.Matcher.MatchName(GeoLevels.Nuts3, mayor.County).Entity;
        if (mayor.Ballot == "PRIMAR GENERAL")
        {
            List<GeoEntity> only = countyEntity is null ? [] : [.. context.Geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId == countyEntity.Id).Take(2)];
            if (only.Count != 1)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"2016: the general mayor of '{mayor.County}' matches no single UAT; not shown.", "2016");
                return null;
            }

            return only[0];
        }

        if (mayor.Siruta.Length > 0)
        {
            if (context.Geography.Matcher.ByLocalCode(mayor.Siruta) is { Level: GeoLevels.Lau } own)
            {
                return own;
            }

            if (context.Geography.MunicipalityOf(mayor.Siruta) is not null)
            {
                sectors++;
                return null;
            }
        }

        var named = countyEntity is null ? null : AepTurnout.MatchUatName(context, countyEntity, mayor.Circumscription, localities);
        if (named is null)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"2016: SIRUTA {mayor.Siruta} '{mayor.Circumscription}' ({mayor.County}) matches no UAT; its elected mayor is not shown.", "2016");
        }
        else
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"2016: SIRUTA {mayor.Siruta} of the mayor list is not in SIRUTA 2026; '{mayor.Circumscription}' ({mayor.County}) matched {named.Id} ({named.Name}) by name.", "2016");
        }

        return named;
    }

    /// <summary>
    /// Names the mayoralties decided only in the rounds run again on 19 June 2016: mayors of the final list whose
    /// circumscription has none in the 5 June list. They are not merged (as 2012's 24 June). Public for tests.
    /// </summary>
    public static void ReportReruns2016(IReadOnlyList<AepMayor2016> firstRound, IReadOnlyList<AepMayor2016> final, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(firstRound);
        ArgumentNullException.ThrowIfNull(final);
        ArgumentNullException.ThrowIfNull(context);
        var known = firstRound.Select(m => (m.Ballot, NameNormalizer.Key(m.County), m.Siruta, NameNormalizer.Key(m.Circumscription))).ToHashSet();
        var reruns = final.Where(m => !known.Contains((m.Ballot, NameNormalizer.Key(m.County), m.Siruta, NameNormalizer.Key(m.Circumscription))))
            .Select(m => context.Geography.Matcher.ByLocalCode(m.Siruta) is { Level: GeoLevels.Lau } uat ? $"{uat.Id} ({uat.Name})" : $"'{m.Circumscription}' ({m.County})")
            .ToList();
        if (reruns.Count > 0)
        {
            context.Issues.Info("source.mayor_rerun", $"2016: the mayor was elected only in the round run again on 19 June 2016, which is not merged, so these UATs have no value for 2016: {string.Join(", ", reruns)}.", "2016");
        }
    }
}
