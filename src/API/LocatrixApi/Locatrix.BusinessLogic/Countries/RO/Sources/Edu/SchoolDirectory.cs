using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// The Ministry's school network as a map from a school's SIIIR code to the SIRUTA code of its locality, one map per
/// school year. A code missing from the exam's own school year is looked up in the nearest other years (reported).
/// </summary>
public sealed class SchoolDirectory(IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> byYear)
{
    /// <summary>Header pairs (SIIIR code, SIRUTA code) of the network files: 2020–2026 workbooks, then 2013–2020 exports.</summary>
    private static readonly (string Code, string Siruta)[] Headers =
        [("COD SIIIR UNITATE", "COD SIRUTA UNITATE"), ("COD SIIIR", "COD SIRUTA")];

    public IReadOnlyCollection<string> SchoolYears => byYear.Keys.ToList();

    public bool Has(string schoolYear) => byYear.ContainsKey(schoolYear);

    /// <summary>The school year nearest to <paramref name="schoolYear"/> that has a network (itself when it has one), or null.</summary>
    public string? Nearest(string schoolYear) =>
        byYear.Keys.OrderBy(y => Distance(y, schoolYear)).ThenByDescending(y => y, StringComparer.Ordinal).FirstOrDefault();

    /// <summary>The SIRUTA code of a school and the school year it was found in, or null.</summary>
    public (string Siruta, string SchoolYear)? Locate(string code, string schoolYear)
    {
        foreach (var year in byYear.Keys.OrderBy(y => Distance(y, schoolYear)).ThenByDescending(y => y, StringComparer.Ordinal))
        {
            if (byYear[year].TryGetValue(code, out var siruta))
            {
                return (siruta, year);
            }
        }

        return null;
    }

    /// <summary>
    /// Checks the rule that the first two digits of a SIIIR code are the SIRUTA county code (JUD) of the school's county:
    /// observed, not documented by the Ministry. Every school of every network year whose locality is in a UAT of the
    /// current SIRUTA is compared. The rule may be used only when nothing contradicts it.
    /// </summary>
    public CountyPrefixCheck CheckCountyPrefix(GeographyReference geography)
    {
        int checkedSchools = 0, mismatches = 0;
        var examples = new List<string>();
        foreach (var (year, codes) in byYear)
        {
            foreach (var (code, siruta) in codes)
            {
                if (geography.MunicipalityOf(siruta) is not { ParentId: { } countyId } || geography.Matcher.ById(countyId) is not { } county)
                {
                    continue;
                }

                checkedSchools++;
                if (CountyPrefix(code) is not { } prefix || prefix != CountyCode(county))
                {
                    mismatches++;
                    if (examples.Count < 10)
                    {
                        examples.Add($"{code} in {county.Name} ({year})");
                    }
                }
            }
        }

        return new CountyPrefixCheck(checkedSchools, mismatches, examples);
    }

    /// <summary>The county whose SIRUTA county code (JUD) is the first two digits of a ten-digit SIIIR code, or null.</summary>
    public static GeoEntity? CountyOfCode(string code, GeographyReference geography) =>
        CountyPrefix(code) is { } prefix
            ? geography.AtLevel(GeoLevels.Nuts3).FirstOrDefault(c => CountyCode(c) == prefix)
            : null;

    /// <summary>
    /// Reads SIIIR code → SIRUTA code from a sheet of a network file: "Cod SIIIR unitate"/"Cod SIRUTA unitate"
    /// (2020–2026; the header is found among the first 20 rows; 2020-2021 splits public and private units into two
    /// sheets) or "Cod SIIIR"/"Cod siruta" (2013–2020 exports, a row per unit and specialisation). Empty when the sheet has
    /// no such header (the 2013–2018 exports that give only locality names). A code listed twice keeps its first
    /// locality; a different second one is reported.
    /// </summary>
    public static Dictionary<string, string> ReadCodes(IEnumerable<string[]> rows, IssueLog issues, string label)
    {
        var codes = new Dictionary<string, string>(StringComparer.Ordinal);
        int iCode = -1, iSiruta = -1, seen = 0, conflicts = 0;
        foreach (var row in rows)
        {
            if (iCode < 0)
            {
                if (++seen > 20)
                {
                    break;
                }

                var keys = row.Select(NameNormalizer.Key).ToArray();
                foreach (var (code, siruta) in Headers)
                {
                    (iCode, iSiruta) = (Array.IndexOf(keys, code), Array.IndexOf(keys, siruta));
                    if (iCode >= 0 && iSiruta >= 0)
                    {
                        break;
                    }

                    iCode = -1;
                }

                continue;
            }

            var school = iCode < row.Length ? ExamFileParser.SchoolCode(row[iCode]) : "";
            var locality = iSiruta < row.Length ? row[iSiruta].Trim() : "";
            if (locality.EndsWith(".0", StringComparison.Ordinal))
            {
                locality = locality[..^2];
            }

            if (school.Length == 0 || locality.Length == 0)
            {
                continue;
            }

            if (!codes.TryAdd(school, locality) && codes[school] != locality)
            {
                conflicts++;
            }
        }

        if (conflicts > 0)
        {
            issues.Warning(IssueCodes.DuplicateObservation,
                $"School network {label}: {conflicts} rows repeat a SIIIR code with another locality; the first is used.");
        }

        return codes;
    }

    /// <summary>"2024-2025" → 2024.</summary>
    public static int StartYear(string schoolYear) =>
        int.Parse(schoolYear.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture);

    /// <summary>The school year that ends with an exam held in June of <paramref name="year"/>: 2026 → "2025-2026".</summary>
    public static string SchoolYearOfExam(int year) => string.Create(CultureInfo.InvariantCulture, $"{year - 1}-{year}");

    private static int? CountyPrefix(string code) =>
        code.Length == 10 && code.All(char.IsAsciiDigit) ? int.Parse(code.AsSpan(0, 2), NumberStyles.None, CultureInfo.InvariantCulture) : null;

    private static int? CountyCode(GeoEntity county) =>
        int.TryParse(county.Codes.Code(GeoCodeSchemes.CountyCode), NumberStyles.None, CultureInfo.InvariantCulture, out var jud) ? jud : null;

    private static int Distance(string a, string b) => Math.Abs(StartYear(a) - StartYear(b));
}

/// <summary>The outcome of <see cref="SchoolDirectory.CheckCountyPrefix"/>: schools compared, contradictions, a few examples.</summary>
public sealed record CountyPrefixCheck(int Checked, int Mismatches, IReadOnlyList<string> Examples)
{
    public bool Holds => Checked > 0 && Mismatches == 0;
}
