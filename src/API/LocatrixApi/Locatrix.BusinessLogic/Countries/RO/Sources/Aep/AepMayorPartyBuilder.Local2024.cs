using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
/// <summary>The 2024 per-county files and the national file's own count of mayors per party.</summary>
public sealed partial class AepMayorPartyBuilder
{
    /// <summary>
    /// Compares the mayors per party found per UAT with the national file's own count of mayors per party (its "-mandate"
    /// columns, summed over the counties) and reports both. Public for tests.
    /// </summary>
    public static void CompareWithMandates(IReadOnlyList<string[]> national, IReadOnlyDictionary<string, string> winners, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(national);
        ArgumentNullException.ThrowIfNull(winners);
        ArgumentNullException.ThrowIfNull(context);
        var header = national[0];
        var file = new Dictionary<string, double>(StringComparer.Ordinal);
        for (var i = 0; i < header.Length; i++)
        {
            if (!header[i].EndsWith("-mandate", StringComparison.Ordinal))
            {
                continue;
            }

            var key = NameNormalizer.Key(header[i][..^"-mandate".Length]);
            key = key == "CANDIDAT INDEPENDENT" ? NameNormalizer.Key(Independent) : key;
            foreach (var row in national.Skip(1))
            {
                if (i < row.Length && Numbers.TryParseFinite(row[i], out var n))
                {
                    file[key] = file.GetValueOrDefault(key) + n;
                }
            }
        }

        var mine = winners.Values.GroupBy(NameNormalizer.Key).ToDictionary(g => g.Key, g => (double)g.Count(), StringComparer.Ordinal);
        var differences = file.Keys.Union(mine.Keys).Where(k => file.GetValueOrDefault(k) != mine.GetValueOrDefault(k)).Order(StringComparer.Ordinal)
            .Select(k => string.Create(CultureInfo.InvariantCulture, $"{k} {mine.GetValueOrDefault(k):0} here, {file.GetValueOrDefault(k):0} in the file")).ToList();
        var message = string.Create(CultureInfo.InvariantCulture,
            $"2024: {mine.Values.Sum():0} mayors found per UAT; the national file counts {file.Values.Sum():0} mayors (its \"-mandate\" columns)");
        if (differences.Count == 0)
        {
            context.Issues.Info("source.national_total", message + "; every party's count is the same.", "2024");
        }
        else
        {
            context.Issues.Info("source.national_total", message + $"; parties that differ: {string.Join("; ", differences)}.", "2024");
        }
    }

    /// <summary>
    /// The parties of the 2024 national mayor file, from its "&lt;party&gt;-voturi" columns ("Candidat Independent " is
    /// "independent"). Public for tests.
    /// </summary>
    public static List<string> PartiesOfNationalFile(IReadOnlyList<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        return [.. rows[0].Where(h => h.EndsWith("-voturi", StringComparison.Ordinal)).Select(h => h[..^"-voturi".Length].Trim()).Where(p => p.Length > 0).Distinct(StringComparer.Ordinal)];
    }

    /// <summary>
    /// The party of a 2024 column "&lt;candidate&gt;-&lt;party&gt;-voturi": the longest party of <paramref name="parties"/> that ends
    /// the column after a '-'; null when none does. The candidate's part is dropped here and never returned. Public for tests.
    /// </summary>
    public static string? Party2024(string column, IReadOnlyList<string> parties)
    {
        ArgumentNullException.ThrowIfNull(column);
        ArgumentNullException.ThrowIfNull(parties);
        if (!column.EndsWith("-voturi", StringComparison.Ordinal))
        {
            return null;
        }

        var body = NameNormalizer.Key(column[..^"-voturi".Length]);
        string? best = null;
        foreach (var party in parties)
        {
            var key = NameNormalizer.Key(party);
            if (key.Length > 0 && body.Length > key.Length && body.EndsWith(key, StringComparison.Ordinal) && body[^(key.Length + 1)] == ' '
                && (best is null || key.Length > NameNormalizer.Key(best).Length))
            {
                best = party;
            }
        }

        return best is null ? null : NameNormalizer.Key(best) == "CANDIDAT INDEPENDENT" ? Independent : best;
    }

    /// <summary>
    /// The party of a 2024 county-file column: a party of the national file, else "independent": independents' columns are
    /// "&lt;candidate&gt;-voturi", with no party part. Public for tests.
    /// </summary>
    public static string PartyOrIndependent2024(string column, IReadOnlyList<string> parties) =>
        Party2024(column, parties) ?? Independent;

    /// <summary>
    /// The party of Bucharest's general mayor in 2024: the votes of each candidate's column added up over the stations of
    /// the file, whose rows carry the sectors' SIRUTA codes; the winner is the candidate with the most. Public for tests.
    /// </summary>
    public static Dictionary<string, string> GeneralMayor2024(IReadOnlyList<string[]> rows, IReadOnlyList<string> parties, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var header = rows[0];
        var siruta = Array.FindIndex(header, h => NameNormalizer.Key(h) == "UAT SIRUTA");
        var columns = Enumerable.Range(0, header.Length).Where(i => header[i].EndsWith("-voturi", StringComparison.Ordinal)).ToList();
        if (siruta < 0 || columns.Count == 0)
        {
            throw new InvalidDataException("The 2024 general mayor file has no uat_siruta column or no votes column.");
        }

        var tally = new Dictionary<string, Dictionary<int, double>>(StringComparer.Ordinal);
        foreach (var row in rows.Skip(1).Where(r => r.Length > siruta && r[siruta].Trim().Length > 0))
        {
            if (context.Geography.MunicipalityOf(row[siruta].Trim()) is not { } city)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"2024: SIRUTA {row[siruta].Trim()} of the general-mayor ballot matches no UAT; its votes are left out.", "2024");
                continue;
            }

            var votes = tally.TryGetValue(city.Id, out var existing) ? existing : tally[city.Id] = [];
            foreach (var i in columns)
            {
                votes[i] = votes.GetValueOrDefault(i) + (i < row.Length && Numbers.TryParseFinite(row[i], out var v) ? v : 0);
            }
        }

        return PickWinners(tally, i => PartyOrIndependent2024(header[i], parties), context, "2024");
    }

    /// <summary>
    /// The winning party per UAT of one 2024 county file (a row per UAT, final count): the candidate (column) with the most
    /// votes, then read as its party, so independents' columns are never added together. Public for tests.
    /// </summary>
    public static Dictionary<string, string> Winners2024(IReadOnlyList<string[]> rows, IReadOnlyList<string> parties, BuildContext context, string county)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var header = rows[0];
        var siruta = Array.FindIndex(header, h => NameNormalizer.Key(h) == "UAT SIRUTA");
        var stage = Array.FindIndex(header, h => NameNormalizer.Key(h) == "REPORT STAGE CODE");
        if (siruta < 0)
        {
            throw new InvalidDataException($"The 2024 mayor file of '{county}' has no uat_siruta column.");
        }

        var partyOf = new Dictionary<int, string>();
        var unknown = 0;
        for (var i = 0; i < header.Length; i++)
        {
            if (!header[i].EndsWith("-voturi", StringComparison.Ordinal))
            {
                continue;
            }

            if (Party2024(header[i], parties) is null)
            {
                unknown++;
            }

            partyOf[i] = PartyOrIndependent2024(header[i], parties);
        }

        if (unknown > 0)
        {
            // The column holds a candidate's name: report only its count.
            context.Issues.Info("source.independent_columns", $"2024 ({county}): {unknown} candidate columns name no party of the national file: read as independent candidates.", "2024");
        }

        var tally = new Dictionary<string, Dictionary<int, double>>(StringComparer.Ordinal);
        var nonFinite = 0;
        foreach (var row in rows.Skip(1))
        {
            if (row.Length <= siruta || row[siruta].Trim().Length == 0)
            {
                continue;
            }

            if (stage >= 0 && stage < row.Length && row[stage].Trim().Length > 0 && !row[stage].Trim().Equals("FINAL", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var code = row[siruta].Trim();
            if (context.Geography.Matcher.ByLocalCode(code) is not { Level: GeoLevels.Lau } uat)
            {
                var message = context.Geography.MunicipalityOf(code) is null
                    ? $"2024 ({county}): SIRUTA {code} matches no UAT; its mayor is not shown."
                    : $"2024 ({county}): SIRUTA {code} is a sector of Bucharest, not a UAT; its sector mayor is not shown.";
                context.Issues.Info(IssueCodes.GeoUnmatched, message, "2024");
                continue;
            }

            // Tallied per candidate (the column), not per party: independents' columns are not pooled.
            var votesOf = tally.TryGetValue(uat.Id, out var existing) ? existing : tally[uat.Id] = [];
            foreach (var column in partyOf.Keys)
            {
                if (column < row.Length && Numbers.TryParseFinite(row[column], out var v) && v > 0)
                {
                    votesOf[column] = votesOf.GetValueOrDefault(column) + v;
                }
                else if (column < row.Length && Numbers.IsNonFinite(row[column]))
                {
                    nonFinite++;
                }
            }
        }

        ReportNonFiniteVotes(nonFinite, $"2024 ({county})", "2024", context);
        return PickWinners(tally, column => partyOf[column], context, "2024");
    }
}
