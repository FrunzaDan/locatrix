using System.Globalization;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// Counts of candidates of one group (a school, a UAT, a county, the country) at one exam. <see cref="Present"/> is the
/// base of the result indicators; <see cref="GradeSum"/> adds up the final averages of the present candidates (the
/// Evaluarea Națională only).
/// </summary>
public sealed record ExamTally(int Enrolled, int Present, int Passed, double GradeSum)
{
    public static readonly ExamTally Zero = new(0, 0, 0, 0);

    public static ExamTally operator +(ExamTally a, ExamTally b) =>
        new(a.Enrolled + b.Enrolled, a.Present + b.Present, a.Passed + b.Passed, a.GradeSum + b.GradeSum);

    public static ExamTally Add(ExamTally a, ExamTally b) => a + b;
}

/// <summary>
/// One exam file reduced to tallies per school (SIIIR code). <see cref="Total"/> counts every candidate record, those
/// without a school code too, so the national values match the Ministry's.
/// </summary>
public sealed record ExamFile(IReadOnlyDictionary<string, ExamTally> BySchool, ExamTally Total, int Rows)
{
    /// <summary>Tallies per county name, for a file that gives the county instead of the school (Evaluarea Națională 2014).</summary>
    public IReadOnlyDictionary<string, ExamTally> ByCountyName { get; init; } = new Dictionary<string, ExamTally>(StringComparer.Ordinal);

    /// <summary>Indicators the file's layout cannot give; they are left out for its year.</summary>
    public IReadOnlyList<string> Lacks { get; init; } = [];
}

/// <summary>
/// A layout of an exam file: the columns to find in its header, in the order the parser reads them. When
/// <see cref="SchoolIsCounty"/> is set, the second column names the county instead of giving the school's SIIIR code.
/// </summary>
public sealed record ExamLayout(string Name, IReadOnlyList<string> Columns, bool SchoolIsCounty = false, IReadOnlyList<string>? Lacks = null);

/// <summary>
/// Parsers for the Ministry of Education's exam files on data.gov.ro: one pseudonymised record per candidate, which is
/// reduced to counts per school at once. Nothing about a single candidate leaves these methods (ADR-0020).
/// </summary>
public static class ExamFileParser
{
    /// <summary>
    /// Evaluarea Națională layouts, columns in the order candidate, school, final grades (Romanian, mother tongue,
    /// mathematics), final average. 2015–2026 share the first (2022 adds four location columns); the 2014 file names the
    /// county, not the school, and lists only the candidates with an average.
    /// </summary>
    public static readonly IReadOnlyList<ExamLayout> NationalEvaluationLayouts =
    [
        new("2015–2026", ["COD UNIC CANDIDAT", "COD SIIIR", "NOTA FINALA ROMANA", "NOTA FINALA LB MATERNA", "NOTA FINALA MATEMATICA", "MEDIA"]),
        new("2014 (county only)", ["COD UNIC CANDIDAT", "JUDET", "NOTA ROMANA", "NOTA LIMBA MATERNA", "NOTA MATEMATICA", "MEDIA EN"],
            SchoolIsCounty: true, Lacks: ["en_candidates_enrolled"]),
    ];

    /// <summary>
    /// Bacalaureat layouts, columns in the order candidate, school, final status, final average: 2014–2021 and 2023–2026
    /// share the first; the 2022 session 1 file has its own.
    /// </summary>
    public static readonly IReadOnlyList<ExamLayout> BaccalaureateLayouts =
    [
        new("2014–2021, 2023–2026", ["Cod unic candidat", "Unitate (SIIIR)", "STATUS", "Medie"]),
        new("2022", ["Cod", "Cod SIIIR", "STATUS_FINAL", "MEDIA_FINALA"]),
    ];

    /// <summary>
    /// The Bacalaureat session 2 file of 2015: the school as the exam application's internal number (SCOALA), not its SIIIR
    /// code; "CNP" holds the pseudonymised candidate code, as in session 1. Read only through <see cref="ExamSchoolCodeMap"/>.
    /// </summary>
    public static readonly ExamLayout BaccalaureateInternalSchoolLayout =
        new("2015 session 2 (internal school number)", ["CNP", "SCOALA", "STATUS_FINAL", "MEDIA_FINALA"]);

    private const double PassingAverage = 5.0;
    private const double BaccalaureatePassingAverage = 6.0;

    /// <summary>
    /// The header of a sheet: the first of its first five rows that holds every column of one of the
    /// <paramref name="layouts"/> (tried in order; compared as name keys, so " COD SIIIR" matches), with the position of
    /// each column. Null when none does: another layout.
    /// </summary>
    public static (ExamLayout Layout, int[] Index)? FindHeader(IEnumerator<string[]> rows, IReadOnlyList<ExamLayout> layouts)
    {
        for (var i = 0; i < 5 && rows.MoveNext(); i++)
        {
            var keys = rows.Current.Select(NameNormalizer.Key).ToArray();
            foreach (var layout in layouts)
            {
                var index = layout.Columns.Select(c => Array.IndexOf(keys, NameNormalizer.Key(c))).ToArray();
                if (index.All(x => x >= 0))
                {
                    return (layout, index);
                }
            }
        }

        return null;
    }

    /// <summary>
    /// Evaluarea Națională: a candidate is present when the file gives a final average (MEDIA), which it does only
    /// for candidates who sat every test; MEDIA is computed from the grades after appeals (NOTA FINALA). "Passed"
    /// counts averages of at least 5, the threshold the Ministry reports. "Absent" or "Eliminat" in place of the average
    /// (2015) means not present. Returns null when the layout differs.
    /// </summary>
    public static ExamFile? ParseNationalEvaluation(IEnumerable<string[]> rows, IssueLog issues, string label)
    {
        using var enumerator = rows.GetEnumerator();
        if (FindHeader(enumerator, NationalEvaluationLayouts) is not { } header)
        {
            return null;
        }

        var (layout, col) = header;

        var reader = new CandidateReader(issues, label, layout.SchoolIsCounty);
        var invalid = 0;
        var inconsistent = 0;
        while (enumerator.MoveNext())
        {
            var row = enumerator.Current;
            if (!reader.Accept(row, Cell(row, col[0])))
            {
                continue;
            }

            var media = Cell(row, col[5]);
            var tally = new ExamTally(1, 0, 0, 0);
            if (media.Length > 0 && TryGrade(media, out var average))
            {
                tally = new ExamTally(1, 1, average >= PassingAverage ? 1 : 0, average);
                if (!MatchesFinalGrades(average, Cell(row, col[2]), Cell(row, col[4]), Cell(row, col[3])))
                {
                    inconsistent++;
                }
            }
            else if (media.Length > 0 && NameNormalizer.Key(media) is not ("ABSENT" or "ELIMINAT"))
            {
                invalid++;
            }

            reader.Add(Cell(row, col[1]), tally);
        }

        if (invalid > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{label}: {invalid} candidates have a final average that is not a grade from 1 to 10; counted as enrolled, not as present.");
        }

        if (inconsistent > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{label}: for {inconsistent} candidates the final average is not the mean of the grades (truncated to 2 decimals); the average is used as published.");
        }

        return reader.Result() with { Lacks = layout.Lacks ?? [] };
    }

    /// <summary>
    /// Bacalaureat: the status is the final result after appeals. Present = every candidate not "Absent", eliminated
    /// ones included, which is the Ministry's base for the pass rate; "Promovat" counts as passed. Returns null when
    /// the layout differs.
    /// </summary>
    public static ExamFile? ParseBaccalaureate(IEnumerable<string[]> rows, IssueLog issues, string label) =>
        ParseBaccalaureate(rows, issues, label, BaccalaureateLayouts, school => school);

    /// <summary>
    /// A Bacalaureat file in the <see cref="BaccalaureateInternalSchoolLayout"/>, each internal school number replaced by
    /// its SIIIR code from <paramref name="schools"/> (a one-to-one <see cref="ExamSchoolCodeMap"/>); a number missing from
    /// it counts as a candidate without a school code. Returns null when the layout differs.
    /// </summary>
    public static ExamFile? ParseBaccalaureate(IEnumerable<string[]> rows, IssueLog issues, string label, IReadOnlyDictionary<string, string> schools) =>
        ParseBaccalaureate(rows, issues, label, [BaccalaureateInternalSchoolLayout], school => schools.GetValueOrDefault(school, ""));

    private static ExamFile? ParseBaccalaureate(
        IEnumerable<string[]> rows, IssueLog issues, string label, IReadOnlyList<ExamLayout> layouts, Func<string, string> schoolCode)
    {
        using var enumerator = rows.GetEnumerator();
        if (FindHeader(enumerator, layouts) is not { } header)
        {
            return null;
        }

        var col = header.Index;

        var reader = new CandidateReader(issues, label, schoolIsCounty: false);
        var unknown = new Dictionary<string, int>(StringComparer.Ordinal);
        var inconsistent = 0;
        while (enumerator.MoveNext())
        {
            var row = enumerator.Current;
            if (!reader.Accept(row, Cell(row, col[0])))
            {
                continue;
            }

            var status = NameNormalizer.Key(Cell(row, col[2]));
            ExamTally tally;
            switch (status)
            {
                case "PROMOVAT":
                    tally = new ExamTally(1, 1, 1, 0);
                    if (!TryGrade(Cell(row, col[3]), out var average) || average < BaccalaureatePassingAverage)
                    {
                        inconsistent++;
                    }

                    break;
                case "NEPROMOVAT" or "ELIMINAT" or "NEEVALUAT":
                    tally = new ExamTally(1, 1, 0, 0);
                    break;
                case "ABSENT":
                    tally = new ExamTally(1, 0, 0, 0);
                    break;
                default:
                    unknown[status] = unknown.GetValueOrDefault(status) + 1;
                    tally = new ExamTally(1, 0, 0, 0);
                    break;
            }

            reader.Add(schoolCode(Cell(row, col[1])), tally);
        }

        foreach (var (status, n) in unknown)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{label}: {n} candidates have the unknown status '{status}'; counted as enrolled, not as present.");
        }

        if (inconsistent > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{label}: {inconsistent} candidates are 'Promovat' without an average of at least 6; counted as passed, as the file says.");
        }

        return reader.Result();
    }

    /// <summary>Whether <paramref name="average"/> is the mean of the final grades truncated to 2 decimals, as the Ministry computes it.</summary>
    public static bool MatchesFinalGrades(double average, string romanian, string maths, string motherTongue)
    {
        var grades = new List<double>();
        foreach (var text in new[] { romanian, maths, motherTongue }.Where(t => t.Length > 0))
        {
            if (!TryGrade(text, out var grade))
            {
                return false;
            }

            grades.Add(grade);
        }

        if (grades.Count < 2)
        {
            return false;
        }

        var truncated = Math.Floor((grades.Average() * 100) + 1e-6) / 100;
        return Math.Abs(truncated - average) < 0.005;
    }

    /// <summary>A grade as written in the files ("8.4499999999999993", "10.0", or with a decimal comma: "6,31"); 1–10 only.</summary>
    public static bool TryGrade(string text, out double grade)
    {
        var normalized = text.Contains('.', StringComparison.Ordinal) ? text : text.Replace(',', '.');
        return double.TryParse(normalized, NumberStyles.Float, CultureInfo.InvariantCulture, out grade) && grade is >= 1 and <= 10;
    }

    /// <summary>
    /// A SIIIR code as the network lists it: a number exported as "161100022" or "161100022.0" is the code
    /// "0161100022" (codes have ten digits; the first two are the county).
    /// </summary>
    public static string SchoolCode(string text)
    {
        var code = text.Trim();
        if (code.EndsWith(".0", StringComparison.Ordinal))
        {
            code = code[..^2];
        }

        return code.Length is > 0 and < 10 && code.All(char.IsAsciiDigit) ? code.PadLeft(10, '0') : code;
    }

    private static string Cell(string[] row, int index) => index < row.Length ? row[index].Trim() : "";

    /// <summary>Accumulates candidates per school (or county); skips blank rows and repeated candidate codes (reported).</summary>
    private sealed class CandidateReader(IssueLog issues, string label, bool schoolIsCounty)
    {
        private readonly Dictionary<string, ExamTally> _bySchool = new(StringComparer.Ordinal);
        private readonly Dictionary<string, ExamTally> _byCounty = new(StringComparer.Ordinal);
        private readonly HashSet<string> _candidates = new(StringComparer.Ordinal);
        private ExamTally _total = ExamTally.Zero;
        private int _rows;
        private int _duplicates;
        private int _withoutSchool;

        public bool Accept(string[] row, string candidate)
        {
            if (row.All(string.IsNullOrWhiteSpace))
            {
                return false;
            }

            _rows++;
            if (candidate.Length > 0 && !_candidates.Add(candidate))
            {
                _duplicates++;
                return false;
            }

            return true;
        }

        public void Add(string school, ExamTally tally)
        {
            _total += tally;
            if (school.Length == 0)
            {
                _withoutSchool++;
                return;
            }

            var target = schoolIsCounty ? _byCounty : _bySchool;
            var key = schoolIsCounty ? school : SchoolCode(school);
            target[key] = target.GetValueOrDefault(key, ExamTally.Zero) + tally;
        }

        public ExamFile Result()
        {
            if (_duplicates > 0)
            {
                issues.Warning(IssueCodes.DuplicateObservation, $"{label}: {_duplicates} rows repeat a candidate code; counted once.");
            }

            if (_withoutSchool > 0)
            {
                issues.Warning(IssueCodes.GeoUnmatched,
                    $"{label}: {_withoutSchool} candidates have no {(schoolIsCounty ? "county" : "school code")}; counted in the national values only.");
            }

            return new ExamFile(_bySchool, _total, _rows) { ByCountyName = _byCounty };
        }
    }
}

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
        int.TryParse(county.Codes.CountyCode, NumberStyles.None, CultureInfo.InvariantCulture, out var jud) ? jud : null;

    private static int Distance(string a, string b) => Math.Abs(StartYear(a) - StartYear(b));
}

/// <summary>The outcome of <see cref="SchoolDirectory.CheckCountyPrefix"/>: schools compared, contradictions, a few examples.</summary>
public sealed record CountyPrefixCheck(int Checked, int Mismatches, IReadOnlyList<string> Examples)
{
    public bool Holds => Checked > 0 && Mismatches == 0;
}

/// <summary>
/// Candidates per UAT, county and country for one exam year, with the schools that could only be placed in their
/// county (by the SIIIR prefix) and those that could not be placed at all.
/// </summary>
public sealed record ExamGeography(
    IReadOnlyDictionary<string, ExamTally> ByGeo,
    IReadOnlyDictionary<string, int> UnmatchedSchools,
    int CandidatesUnmatched,
    IReadOnlyDictionary<string, int> CandidatesByFallbackYear)
{
    /// <summary>Schools (SIIIR code → candidates) in no UAT, counted in the county their code starts with.</summary>
    public IReadOnlyDictionary<string, int> CountyOnlySchools { get; init; } = new Dictionary<string, int>(StringComparer.Ordinal);

    /// <summary>Candidates counted in a county but in no UAT: those of <see cref="CountyOnlySchools"/> and of county-only files.</summary>
    public int CandidatesCountyOnly { get; init; }

    /// <summary>The tallies of the candidates counted in a county but in no UAT, per county id.</summary>
    public IReadOnlyDictionary<string, ExamTally> CountyOnlyByCounty { get; init; } = new Dictionary<string, ExamTally>(StringComparer.Ordinal);
}

public static class ExamAggregation
{
    /// <summary>
    /// Adds up school tallies per UAT (school → SIRUTA locality → UAT) and per county (all the county's candidates,
    /// whatever the size of their UAT). With <paramref name="countyByPrefix"/>, a school in no UAT counts in the county its
    /// SIIIR code starts with (<see cref="SchoolDirectory.CheckCountyPrefix"/>). A file that names counties instead of
    /// schools adds to the counties only. The national value is the file's total: every candidate, placed or not.
    /// </summary>
    public static ExamGeography Aggregate(ExamFile file, SchoolDirectory schools, string schoolYear, GeographyReference geography, bool countyByPrefix = false)
    {
        var byGeo = new Dictionary<string, ExamTally>(StringComparer.Ordinal);
        var unmatched = new Dictionary<string, int>(StringComparer.Ordinal);
        var countyOnly = new Dictionary<string, int>(StringComparer.Ordinal);
        var countyOnlyByCounty = new Dictionary<string, ExamTally>(StringComparer.Ordinal);
        var fallback = new Dictionary<string, int>(StringComparer.Ordinal);
        int candidatesUnmatched = 0, candidatesCountyOnly = 0;
        foreach (var (code, tally) in file.BySchool)
        {
            var found = schools.Locate(code, schoolYear);
            var uat = found is { } f ? geography.MunicipalityOf(f.Siruta) : null;
            if (uat is null)
            {
                if (countyByPrefix && SchoolDirectory.CountyOfCode(code, geography) is { } county)
                {
                    Add(county.Id, tally);
                    countyOnlyByCounty[county.Id] = countyOnlyByCounty.GetValueOrDefault(county.Id, ExamTally.Zero) + tally;
                    countyOnly[code] = tally.Enrolled;
                    candidatesCountyOnly += tally.Enrolled;
                    continue;
                }

                var key = found is { } g ? $"{code} (SIRUTA {g.Siruta})" : code;
                unmatched[key] = tally.Enrolled;
                candidatesUnmatched += tally.Enrolled;
                continue;
            }

            if (found!.Value.SchoolYear != schoolYear)
            {
                fallback[found.Value.SchoolYear] = fallback.GetValueOrDefault(found.Value.SchoolYear) + tally.Enrolled;
            }

            Add(uat.Id, tally);
            if (uat.ParentId is { } parent)
            {
                Add(parent, tally);
            }
        }

        foreach (var (name, tally) in file.ByCountyName)
        {
            if (geography.Matcher.MatchName(GeoLevels.Nuts3, name).Entity is { } county)
            {
                Add(county.Id, tally);
                countyOnlyByCounty[county.Id] = countyOnlyByCounty.GetValueOrDefault(county.Id, ExamTally.Zero) + tally;
                candidatesCountyOnly += tally.Enrolled;
            }
            else
            {
                unmatched[$"county '{name}'"] = tally.Enrolled;
                candidatesUnmatched += tally.Enrolled;
            }
        }

        byGeo[geography.CountryCode] = file.Total;
        return new ExamGeography(byGeo, unmatched, candidatesUnmatched, fallback)
        {
            CountyOnlySchools = countyOnly,
            CandidatesCountyOnly = candidatesCountyOnly,
            CountyOnlyByCounty = countyOnlyByCounty,
        };

        void Add(string geo, ExamTally tally) => byGeo[geo] = byGeo.GetValueOrDefault(geo, ExamTally.Zero) + tally;
    }
}
