namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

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
