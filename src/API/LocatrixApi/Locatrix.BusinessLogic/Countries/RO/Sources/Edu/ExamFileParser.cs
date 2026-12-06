using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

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
        return Numbers.TryParseFinite(normalized, out grade) && grade is >= 1 and <= 10;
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
