using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// The classes and pupils of one level in one place of a file: the county's code ("AB"), the municipality's name (files up to
/// 2024-2025) or the unit's SIIIR code and locality (from 2025-2026, which no longer names the municipality).
/// </summary>
public sealed record ClassGroup(string County, string Place, string? Unit, string Level, bool Simultaneous, double Classes, double Pupils);

/// <summary>
/// What a class file holds: its groups, the rows read, the exact repeats dropped, the "Suplimentar" classes left out, and the
/// file's own total row (the first with a blank level) beside the sum of all its rows, when it has one.
/// </summary>
public sealed record ClassFile(
    IReadOnlyList<ClassGroup> Groups, int Rows, int Repeated, double SupplementaryClasses, double SupplementaryPupils, int Unreadable,
    double? TotalClasses, double? TotalPupils, double SumClasses, double SumPupils);

/// <summary>
/// Reads the Ministry of Education's class lists (one row per kind of class in a school). A class of several grades taught
/// together is split over its rows as fractions (0.5 + 0.5), so the "classes" column is added, rows are never counted.
/// </summary>
public static class SchoolClassFiles
{
    public const string Kindergarten = "PRESCOLAR";
    public const string Primary = "PRIMAR";
    public const string LowerSecondary = "GIMNAZIAL";
    public const string HighSchool = "LICEAL";
    public const string Vocational = "PROFESIONAL";
    public const string PostSecondary = "POSTLICEAL";

    private static readonly string[] ClassColumns = ["CLASE EXISTENTE", "NUMARUL CLASELOR EXISTENTE", "CLASE EXIST ANTERIOR FORMATIUN"];
    private static readonly string[] PupilColumns = ["NR ELEVI DISTINCTI", "NUMARUL ELEVILOR EXISTENTI", "ELEVI EXIST ANTERIOR ASOC"];
    private static readonly string[] UnitColumns = ["COD SIIIR UNITATE", "COD UNITATE PLAN"];

    private const string MunicipalityColumn = "LOCALITATE SUPERIOARA";

    /// <summary>The groups of a file, or an exception when no row has the headings. Public for tests.</summary>
    public static ClassFile Read(IEnumerable<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        int[]? at = null;
        var groups = new Dictionary<(string County, string Place, string? Unit, string Level, bool Simultaneous), (double Classes, double Pupils)>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        int read = 0, repeated = 0, unreadable = 0, skipped = 0;
        double extraClasses = 0, extraPupils = 0, sumClasses = 0, sumPupils = 0;
        double? totalClasses = null, totalPupils = null;
        foreach (var row in rows)
        {
            if (at is null)
            {
                at = Header(row);
                if (at is null && ++skipped > 20)
                {
                    break;
                }

                continue;
            }

            string Cell(int column) => column >= 0 && column < row.Length ? (row[column] ?? "").Trim() : "";
            double Number(int column)
            {
                var text = Cell(column);
                if (text.Length == 0)
                {
                    return 0;
                }

                if (Numbers.TryParseFinite(text, out var value) && value >= 0)
                {
                    return value;
                }

                unreadable++;
                return 0;
            }

            var level = NameNormalizer.Key(Cell(at[1]));
            if (level.Length == 0)
            {
                // The first row without a level is the file's own total; the rows after it are someone's sums beside the table.
                (totalClasses, totalPupils) = totalClasses is null ? (Number(at[2]), Number(at[3])) : (totalClasses, totalPupils);
                continue;
            }

            var (classes, pupils) = (Number(at[2]), Number(at[3]));
            sumClasses += classes;
            sumPupils += pupils;

            read++;
            // Only a file that names the unit can tell a class written twice from two units with equal classes (2020-2021 does not).
            if (at[5] >= 0 && !seen.Add(Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\u001f', row))))))
            {
                repeated++;
                continue;
            }

            var teaching = NameNormalizer.Key(Cell(at[4]));
            if (teaching == "SUPLIMENTAR")
            {
                extraClasses += classes;
                extraPupils += pupils;
                continue;
            }

            // Some rows of 2015-2018 leave the municipality blank (Caraș-Severin): the school's locality says it instead.
            var (municipality, unit) = (Cell(at[6]), at[6] >= 0 ? null : Cell(at[5]));
            var key = (Cell(at[0]).ToUpperInvariant(), municipality.Length > 0 ? municipality : Cell(at[7]), unit, level, teaching == "SIMULTAN");
            var sum = groups.GetValueOrDefault(key);
            groups[key] = (sum.Classes + classes, sum.Pupils + pupils);
        }

        return at is null
            ? throw new InvalidDataException("The class file has no row with the expected headings.")
            : new ClassFile([.. groups.Select(g => new ClassGroup(g.Key.County, g.Key.Place, g.Key.Unit, g.Key.Level, g.Key.Simultaneous, g.Value.Classes, g.Value.Pupils))],
                read, repeated, extraClasses, extraPupils, unreadable, totalClasses, totalPupils, sumClasses, sumPupils);
    }

    /// <summary>The columns: county, level, classes, pupils, kind of teaching, unit, municipality, locality; null when the row is not the heading.</summary>
    private static int[]? Header(string[] row)
    {
        var keys = row.Select(c => NameNormalizer.Key(c ?? "")).ToArray();
        int Find(params string[] names) => names.Select(n => Array.IndexOf(keys, n)).FirstOrDefault(i => i >= 0, -1);
        int[] at =
        [
            Find("JUDET", "JUDET PJ"), Find("NIVEL", "NIVEL INVATAMANT"), Find(ClassColumns), Find(PupilColumns), Find("TIP PREDARE"),
            Find(UnitColumns), Find(MunicipalityColumn), Find("LOCALITATE UNITATE", "LOCALITATE"),
        ];
        return at.Take(5).All(i => i >= 0) && (at[6] >= 0 || (at[5] >= 0 && at[7] >= 0)) ? at : null;
    }
}
