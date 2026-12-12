using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
/// <summary>The 2020 polling-station file: the winning party per UAT.</summary>
public sealed partial class AepMayorPartyBuilder
{
    /// <summary>The party of a 2020 competitor: the competitor as written, or "independent" for "CANDIDAT INDEPENDENT-&lt;name&gt;".</summary>
    public static string Party2020(string competitor)
    {
        ArgumentNullException.ThrowIfNull(competitor);
        return NameNormalizer.Key(competitor).StartsWith("CANDIDAT INDEPENDENT", StringComparison.Ordinal) ? Independent : competitor.Trim();
    }

    /// <summary>
    /// The winning party per UAT in the 2020 polling-station file: valid votes ("VVE") summed per UAT and competitor on the
    /// mayor ballot ("P"); Bucharest's general-mayor ballot ("PG") summed over its sectors. The competitor as written is one
    /// candidate (each independent is its own "CANDIDAT INDEPENDENT-&lt;name&gt;"): the winner is the candidate with the most
    /// votes, then read as its party. Public for tests.
    /// </summary>
    public static Dictionary<string, string> Winners2020(IEnumerable<string[]> rows, BuildContext context, UatLocalities? localities = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        using var enumerator = rows.GetEnumerator();
        if (!enumerator.MoveNext())
        {
            throw new InvalidDataException("The 2020 locals file is empty.");
        }

        var header = enumerator.Current.Select(h => NameNormalizer.Key(h)).ToArray();
        int Col(string name) => Array.IndexOf(header, name) is var i and >= 0 ? i : throw new InvalidDataException($"The 2020 locals file has no column '{name}'.");
        int tip = Col("TIP"), siruta = Col("UAT SIRUTA"), competitor = Col("COMPETITOR"), votes = Col("VVE");
        int countyName = Col("COUNTY NAME"), uatName = Col("UAT NAME");
        var byName = new Dictionary<string, GeoEntity?>(StringComparer.Ordinal);
        var tally = new Dictionary<string, Dictionary<string, double>>(StringComparer.Ordinal);
        var sectors = new HashSet<string>(StringComparer.Ordinal);
        var unmatched = new HashSet<string>(StringComparer.Ordinal);
        var nonFinite = 0;
        while (enumerator.MoveNext())
        {
            var row = enumerator.Current;
            context.RowsRead++;
            if (row.Length <= votes)
            {
                continue;
            }

            var ballot = row[tip].Trim();
            if (ballot is not ("P" or "PG") || !Numbers.TryParseFinite(row[votes], out var v))
            {
                nonFinite += ballot is "P" or "PG" && Numbers.IsNonFinite(row[votes]) ? 1 : 0;
                continue;
            }

            var code = row[siruta].Trim();
            var own = context.Geography.Matcher.ByLocalCode(code);
            string place;
            if (ballot == "PG")
            {
                if (context.Geography.MunicipalityOf(code) is not { } city)
                {
                    unmatched.Add(code);
                    continue;
                }

                place = city.Id;
            }
            else if (own?.Level == GeoLevels.Lau)
            {
                place = own.Id;
            }
            else if (context.Geography.MunicipalityOf(code) is not null)
            {
                sectors.Add(code);
                continue;
            }
            else if (NamedUat(code, row[countyName], row[uatName]) is { } named)
            {
                place = named.Id;
            }
            else
            {
                unmatched.Add(code);
                continue;
            }

            // Tallied per candidate (the competitor as written), not per party: independents are not pooled.
            var candidate = row[competitor].Trim();
            var votesOf = tally.TryGetValue(place, out var existing) ? existing : tally[place] = new Dictionary<string, double>(StringComparer.Ordinal);
            votesOf[candidate] = votesOf.GetValueOrDefault(candidate) + v;
        }

        if (sectors.Count > 0)
        {
            context.Issues.Info("source.sector_mayors", $"2020: {sectors.Count} sector mayor ballots (Bucharest's sectors, not UATs) are not shown.", "2020");
        }

        foreach (var code in unmatched.Order(StringComparer.Ordinal))
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"2020: SIRUTA {code} of the mayor ballot matches no UAT; its mayor is not shown.", "2020");
        }

        ReportNonFiniteVotes(nonFinite, "2020", "2020", context);

        return PickWinners(tally, Party2020, context, "2020");

        // A code SIRUTA 2026 no longer has (Băneasa, Constanța: 63171 in 2020): the UAT by its name, reported once.
        GeoEntity? NamedUat(string code, string county, string uat)
        {
            if (byName.TryGetValue(code, out var known))
            {
                return known;
            }

            var countyEntity = context.Geography.Matcher.MatchName(GeoLevels.Nuts3, county).Entity;
            var named = countyEntity is null || uat.Trim().Length == 0 ? null : AepTurnout.MatchUatName(context, countyEntity, uat.Trim(), localities);
            if (named is not null)
            {
                context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"2020: SIRUTA {code} of the mayor ballot is not in SIRUTA 2026; '{uat.Trim()}' ({county.Trim()}) matched {named.Id} ({named.Name}) by name.", "2020");
            }

            byName[code] = named;
            return named;
        }
    }
}
