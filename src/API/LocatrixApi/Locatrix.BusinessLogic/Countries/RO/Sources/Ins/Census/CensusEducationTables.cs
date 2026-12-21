using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>Illiterate residents of one sex in table 3.3.1 (2021), and how many of them INS lists with no known mother tongue.</summary>
public sealed record CensusIlliterates(double Total, double LanguageUnknown);

/// <summary>
/// Readers of INS's census tables by highest completed level of education: table 16 of the 2011 census (per UAT,
/// residents aged 10 and over) and table 3.3 of the 2021 census (per county, residents of every age). Only layout is
/// read here; <see cref="CensusEducationBuilder"/> matches places and works out the published levels.
/// </summary>
public static partial class CensusEducationTables
{
    /// <summary>The number of table 16's file ("sR_TAB_16.xls"), for messages.</summary>
    public const string Table2011 = "16 (2011)";

    /// <summary>The number of the 2021 table per county, for messages.</summary>
    public const string Table2021 = "3.3.2";

    /// <summary>Columns 1–11 of table 16, in INS's order: ids used in messages and by the builder.</summary>
    public static readonly IReadOnlyList<string> Columns2011 =
    [
        "population_10_plus", "higher_education", "bachelor_level", "post_secondary", "secondary", "high_school",
        "vocational_school", "lower_secondary", "primary", "no_school", "illiterate",
    ];

    /// <summary>Columns 1–13 of table 3.3.2, in INS's order.</summary>
    public static readonly IReadOnlyList<string> Columns2021 =
    [
        "resident_population", "higher_education", "bachelor_level", "post_secondary", "secondary", "high_school",
        "vocational_school", "lower_secondary", "primary", "preschool", "no_school", "illiterate", "under_2",
    ];

    /// <summary>The sheet columns of table 16's columns 1–11: column 3 is two merged cells wide.</summary>
    private static readonly int[] Cells2011 = [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12];

    /// <summary>
    /// Names of table 16 that no SIRUTA name of the county matches (each checked against SIRUTA 2026-S1 on 2026-12-21, a
    /// UAT of the county that had no row otherwise): county and label as the table writes them → SIRUTA's name and the reason, reported.
    /// </summary>
    public static readonly IReadOnlyDictionary<(string County, string Label), (string Name, string Reason)> Names2011 =
        new Dictionary<(string, string), (string, string)>
        {
            [("ARAD", "FANTINELE")] = ("Fântânele", OldSpelling),
            [("BIHOR", "CIUHOI")] = ("Sâniob", "the commune Ciuhoi is named Sâniob in SIRUTA (28610; TEMPO labels it 28610 SANIOB)"),
            [("BISTRITA-NASAUD", "SANMIHAIU DE CIMPIE")] = ("Sânmihaiu De Câmpie", OldSpelling),
            [("BISTRITA-NASAUD", "SILIVASU DE CIMPIE")] = ("Silivașu De Câmpie", OldSpelling),
            [("BRAILA", "RIMNICELU")] = ("Râmnicelu", OldSpelling),
            [("CONSTANTA", "41509")] = ("23 August", "the spreadsheet turned the name into a date: 41509 is the day number of 23 August 2013"),
            [("DAMBOVITA", "VALENI-DIMBOVITA")] = ("Văleni-Dâmbovița", OldSpelling),
            [("DAMBOVITA", "VIRFURI")] = ("Vârfuri", OldSpelling),
            [("DOLJ", "BIRCA")] = ("Bârca", OldSpelling),
            [("DOLJ", "GINGIOVA")] = ("Gângiova", OldSpelling),
            [("IALOMITA", "BRAZII")] = ("Rădulești", "the commune Brazii was renamed Rădulești by Law 150/2011 (Monitorul Oficial nr. 482 of 7 July 2011); SIRUTA 101243"),
            [("MEHEDINTI", "MUNICIPIUL DROBETA-TURNU SEVERI")] = ("Municipiul Drobeta-Turnu Severin", CutShort),
            [("MURES", "RICIU")] = ("Râciu", OldSpelling),
            [("SATU MARE", "ACIS")] = ("Acâș", OldSpelling),
            [("SIBIU", "BIRGHIS")] = ("Bârghiș", OldSpelling),
            [("SUCEAVA", "MUNICIPIUL CAMPULUNG MOLDOVENES")] = ("Municipiul Câmpulung Moldovenesc", CutShort),
        };

    private const string OldSpelling = "the table writes the old spelling with I (î) for â";

    private const string CutShort = "the table cuts the name short";

    private static readonly string[] Header2011 =
        ["POPULATIA STABILA", "DE 10 ANI", "Superior", "maistri", "Secundar", "Liceal", "ucenici", "gimnazial", "Primar", "Fara scoala absolvita", "Persoane analfabete"];

    private static readonly string[] Header2021 =
        ["POPULATIA REZIDENTA", "Superior", "Universitar de licenta", "Postliceal", "Liceal", "ucenici", "gimnazial", "Primar", "Prescolar", "Fara scoala absolvita", "Persoane analfabete", "sub 2 ani"];

    /// <summary>The link to table 16 on the 2011 results page. Exactly one.</summary>
    public static string FindTable2011(string html)
    {
        var links = Table16Link().Matches(html).Select(m => m.Groups[1].Value).Distinct(StringComparer.Ordinal).ToList();
        return links.Count == 1
            ? links[0]
            : throw new InvalidDataException($"Census 2011 results page: expected one link to sR_TAB_16.xls, found {links.Count}.");
    }

    /// <summary>
    /// Reads table 16: every place is a label row followed by its rows "Ambele sexe", "Masculin" and "Feminin". ROMANIA
    /// comes first; a county is the label right before "A. MUNICIPII SI ORASE", and holds its towns, then "B. COMUNE" and
    /// its communes. Bucharest lists its six sectors instead of a UAT row. Both sexes are read; the men and women
    /// are only added up as a check.
    /// </summary>
    public static CensusTableData Read2011(IReadOnlyList<string[]> rows, IssueLog issues)
    {
        var start = DataStart(rows, Table2011, Header2011, Cells2011);
        var places = new List<(string Label, CensusRow? Row)>();
        for (var i = start; i < rows.Count; i++)
        {
            var label = Cell(rows[i], 0);
            if (label.StartsWith('*'))
            {
                break; // the legend under the table
            }

            if (label.Length == 0)
            {
                continue;
            }

            if (NameNormalizer.Key(label) != "AMBELE SEXE")
            {
                places.Add(Cells2011.All(c => Cell(rows[i], c).Length == 0)
                    ? (label, null)
                    : throw new InvalidDataException($"Census table {Table2011}: '{label}' is neither a place nor a row of both sexes."));
                continue;
            }

            if (places.Count == 0 || places[^1].Row is not null || i + 2 >= rows.Count
                || NameNormalizer.Key(Cell(rows[i + 1], 0)) != "MASCULIN" || NameNormalizer.Key(Cell(rows[i + 2], 0)) != "FEMININ")
            {
                throw new InvalidDataException($"Census table {Table2011}: row {i + 1} is not a place's rows of both sexes, men and women.");
            }

            var place = places[^1].Label;
            var both = Row(place, rows[i], Cells2011, Table2011);
            CheckSexes(both, Row(place, rows[i + 1], Cells2011, Table2011), Row(place, rows[i + 2], Cells2011, Table2011), issues);
            places[^1] = (place, both);
            i += 2;
        }

        return Structure(places);
    }

    /// <summary>The table with the names of <see cref="Names2011"/> replaced by SIRUTA's, each reported.</summary>
    public static CensusTableData WithSirutaNames(CensusTableData table, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(issues);
        CensusRow Named(string county, CensusRow row)
        {
            if (!Names2011.TryGetValue((county, row.Label), out var name))
            {
                return row;
            }

            issues.Info(IssueCodes.GeoFuzzyMatch, $"Census table {Table2011}: '{row.Label}' ({county}) is read as {name.Name}: {name.Reason}.");
            return row with { Label = name.Name };
        }

        return table with { Blocks = [.. table.Blocks.Select(b => b with { Localities = [.. b.Localities.Select(l => Named(b.County.Label, l))] })] };
    }

    /// <summary>
    /// Reads sheet 3.3.2: ROMANIA, then each county, each as its total row right before a row "LIMBA MATERNA" (its rows
    /// by mother tongue, not read here).
    /// </summary>
    public static (CensusRow National, IReadOnlyList<CensusRow> Counties) Read2021(IReadOnlyList<string[]> rows)
    {
        var cells = Enumerable.Range(1, Columns2021.Count).ToArray();
        var data = rows.Skip(DataStart(rows, Table2021, Header2021, cells)).Where(r => Cell(r, 0).Length > 0).ToList();
        var places = data.Zip(data.Skip(1)).Where(p => NameNormalizer.Key(Cell(p.Second, 0)) == "LIMBA MATERNA")
            .Select(p => Row(Cell(p.First, 0), p.First, cells, Table2021)).ToList();
        return places.Count > 0 && NameNormalizer.Key(places[0].Label) == "ROMANIA"
            ? (places[0], [.. places.Skip(1)])
            : throw new InvalidDataException($"Census table {Table2021}: the first place is not ROMANIA.");
    }

    /// <summary>
    /// The illiterate men and women of sheet 3.3.1 (the country, urban and rural together) with those whose mother tongue
    /// is not available: what shows that INS's 2021 count of illiterate women is not usable.
    /// </summary>
    public static (CensusIlliterates Men, CensusIlliterates Women) ReadIlliterates2021(IReadOnlyList<string[]> rows)
    {
        var column = Enumerable.Range(0, Columns2021.Count).Single(c => Columns2021[c] == "illiterate") + 1;
        var data = rows.Skip(DataStart(rows, "3.3.1", Header2021, [.. Enumerable.Range(1, Columns2021.Count)])).ToList();

        CensusIlliterates Of(string sex)
        {
            var block = data.SkipWhile(r => NameNormalizer.Key(Cell(r, 0)) != sex).ToList();
            var unknown = block.FirstOrDefault(r => NameNormalizer.Key(Cell(r, 0)) == "INFORMATIE NEDISPONIBILA");
            return block.Count > 0 && unknown is not null
                && CensusTableBuilder.ParseCount(Cell(block[0], column), "3.3.1", sex, column) is { } total
                && CensusTableBuilder.ParseCount(Cell(unknown, column), "3.3.1", sex, column) is { } notKnown
                ? new CensusIlliterates(total, notKnown)
                : throw new InvalidDataException($"Census table 3.3.1: no illiterate residents for {sex}.");
        }

        return (Of("MASCULIN"), Of("FEMININ"));
    }

    /// <summary>Groups the places of table 16 into the country, its counties and the subtotals to check.</summary>
    private static CensusTableData Structure(List<(string Label, CensusRow? Row)> places)
    {
        CensusRow RowOf(int i) => places[i].Row ?? throw new InvalidDataException($"Census table {Table2011}: '{places[i].Label}' has no values.");
        bool Is(int i, string start) => i < places.Count && NameNormalizer.Key(places[i].Label).StartsWith(start, StringComparison.Ordinal);

        if (places.Count == 0 || NameNormalizer.Key(places[0].Label) != "ROMANIA")
        {
            throw new InvalidDataException($"Census table {Table2011}: the first place is not ROMANIA.");
        }

        var blocks = new List<CensusBlock>();
        var subtotals = new List<CensusSubtotal>();
        for (var i = 1; i < places.Count;)
        {
            if (!Is(i + 1, "A MUNICIPII SI ORASE"))
            {
                throw new InvalidDataException($"Census table {Table2011}: '{places[i].Label}' is not followed by 'A. MUNICIPII SI ORASE'.");
            }

            var county = RowOf(i++);
            var localities = new List<CensusRow>();
            var sections = new List<CensusRow>();
            while (i < places.Count && !Is(i + 1, "A MUNICIPII SI ORASE"))
            {
                var section = RowOf(i++);
                sections.Add(section);
                var parts = new List<CensusRow>();
                for (; i < places.Count && !Is(i, "B COMUNE") && !Is(i + 1, "A MUNICIPII SI ORASE"); i++)
                {
                    // Bucharest: its own label again, without values, before the sectors.
                    if (places[i].Row is not null || places[i].Label != county.Label)
                    {
                        parts.Add(RowOf(i));
                    }
                }

                if (parts.Count > 0)
                {
                    subtotals.Add(new CensusSubtotal($"{county.Label} {section.Label}", section, parts));
                    localities.AddRange(parts.Where(p => !NameNormalizer.Key(p.Label).StartsWith("BUCURESTI SECTORUL ", StringComparison.Ordinal)));
                }
            }

            subtotals.Add(new CensusSubtotal($"{county.Label} towns + communes", county, sections));
            blocks.Add(new CensusBlock(county, localities));
        }

        return new CensusTableData(RowOf(0), blocks, subtotals);
    }

    private static void CheckSexes(CensusRow both, CensusRow men, CensusRow women, IssueLog issues)
    {
        for (var i = 0; i < both.Values.Count; i++)
        {
            if (both.Values[i] is { } total && men.Values[i] is { } m && women.Values[i] is { } w && Math.Abs(m + w - total) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid, string.Create(CultureInfo.InvariantCulture,
                    $"Census table {Table2011}, {both.Label}, {Columns2011[i]}: men and women add up to {m + w:0}, not to {total:0}."));
            }
        }
    }

    private static CensusRow Row(string label, string[] row, int[] cells, string table) =>
        new(label, [.. cells.Select((c, i) => CensusTableBuilder.ParseCount(Cell(row, c), table, label, i + 1))]);

    /// <summary>The row after the column-number row ("A", 1 … n), checked against the header words above it.</summary>
    private static int DataStart(IReadOnlyList<string[]> rows, string table, string[] words, int[] cells)
    {
        for (var i = 0; i < rows.Count; i++)
        {
            if (Cell(rows[i], 0) == "A" && cells.Select((c, n) => Cell(rows[i], c) == (n + 1).ToString(CultureInfo.InvariantCulture)).All(x => x))
            {
                var header = string.Join('|', rows.Take(i).SelectMany(r => r).Select(Squeezed));
                var missing = words.Where(w => !header.Contains(Squeezed(w), StringComparison.Ordinal)).ToList();
                return missing.Count == 0
                    ? i + 1
                    : throw new InvalidDataException($"Census table {table}: unexpected header (missing: {string.Join(", ", missing)}).");
            }
        }

        throw new InvalidDataException($"Census table {table}: no column-number row (A, 1 … {cells.Length}).");
    }

    private static string Squeezed(string text) => NameNormalizer.Key(text).Replace(" ", "", StringComparison.Ordinal);

    private static string Cell(string[] row, int index) => index < row.Length ? row[index].Trim() : "";

    [GeneratedRegex("href=\"(https://www\\.recensamantromania\\.ro/wp-content/uploads/[^\"]*/sR_TAB_16\\.xls)\"", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Table16Link();
}
