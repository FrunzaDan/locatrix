using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
/// <summary>The 2012 regional files: the elected mayor's party per UAT.</summary>
public sealed partial class AepMayorPartyBuilder
{
    /// <summary>
    /// The elected mayor's party per UAT in one 2012 regional file: the circumscription rows (polling station 0) of the
    /// mayor ballot (TIPPV 1) of the first round whose competitor AEP marks as elected (MAN_1 = 1); the party is DENP
    /// ("CANDIDAT INDEPENDENT" is "independent"). The circumscription is matched to a UAT of its county by name
    /// (<see cref="UatNameMatcher"/>); Bucharest's general mayor (TIPPV 0 in the county of a single UAT) is Bucharest's.
    /// Candidate names (NUMEC) and sex are never read. Rounds run again (TUR 2) are reported, not merged. Public for tests.
    /// </summary>
    public static Dictionary<string, string> Winners2012(IEnumerable<string[]> rows, BuildContext context, string fileName, UatLocalities? localities = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        using var enumerator = rows.GetEnumerator();
        if (!enumerator.MoveNext())
        {
            throw new InvalidDataException($"The 2012 locals file {fileName} is empty.");
        }

        var header = enumerator.Current.Select(h => NameNormalizer.Key(h)).ToArray();
        int Col(string name) => Array.IndexOf(header, name) is var i and >= 0 ? i : throw new InvalidDataException($"The 2012 locals file {fileName} has no column '{name}'.");
        int tur = Col("TUR"), county = Col("DEN JUD"), circ = Col("DEN CIRC"), sv = Col("SV"), tippv = Col("TIPPV"), elected = Col("MAN 1"), party = Col("DENP");
        var winners = new Dictionary<string, string>(StringComparer.Ordinal);
        var rerun = new List<string>();
        var sectors = 0;
        foreach (var row in Enumerate(enumerator))
        {
            context.RowsRead++;
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            if (Cell(sv) != "0" || Cell(elected) != "1" || Cell(tippv) is not ("1" or "0"))
            {
                continue;
            }

            if (context.Geography.Matcher.MatchName(GeoLevels.Nuts3, Cell(county)).Entity is not { } countyEntity)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"2012 ({fileName}): county '{Cell(county)}' matches none; its elected mayors are not shown.", "2012");
                continue;
            }

            var uats = context.Geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId == countyEntity.Id).Take(2).ToList();
            GeoEntity? uat;
            if (Cell(tippv) == "0")
            {
                // The general mayor of a county that is one municipality (Bucharest); elsewhere TIPPV 0 is the county council's president.
                if (uats.Count != 1)
                {
                    continue;
                }

                uat = uats[0];
            }
            else if (NameNormalizer.Key(Cell(circ)).Contains("SECTOR", StringComparison.Ordinal))
            {
                sectors++;
                continue;
            }
            else
            {
                uat = AepTurnout.MatchUatName(context, countyEntity, Cell(circ), localities);
                if (uat is null)
                {
                    context.Issues.Warning(IssueCodes.GeoUnmatched, $"2012: '{Cell(circ)}' ({countyEntity.Name}) matches no UAT; its elected mayor is not shown.", countyEntity.Id);
                }
            }

            if (uat is null)
            {
                continue;
            }

            if (Cell(tur) != "1")
            {
                rerun.Add($"{uat.Id} ({uat.Name})");
                continue;
            }

            var name = NameNormalizer.Key(Cell(party)) == "CANDIDAT INDEPENDENT" ? Independent : Cell(party);
            if (!winners.TryAdd(uat.Id, name))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"2012: two elected mayors for {uat.Id} ({uat.Name}); the first is kept.", uat.Id);
            }
        }

        if (sectors > 0)
        {
            context.Issues.Info("source.sector_mayors", $"2012 ({fileName}): {sectors} sector mayors (Bucharest's sectors, not UATs) are not shown.", "2012");
        }

        if (rerun.Count > 0)
        {
            context.Issues.Info("source.mayor_rerun", $"2012 ({fileName}): the mayor was elected only in the election run again on 24 June 2012, which is not merged, so these UATs have no value for 2012: {string.Join(", ", rerun)}.", "2012");
        }

        return winners;
    }
}
