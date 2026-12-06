using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>The group of candidates a value is computed from: all enrolled, or those present.</summary>
public enum ExamBase
{
    Enrolled,
    Present,
}

/// <summary>An indicator of an exam dataset: its definition, the candidates it is computed over, and its value.</summary>
/// <param name="Base">The group of candidates the value is computed from; below <see cref="ExamResultsBuilder.MinCandidates"/> the value is withheld.</param>
public sealed record ExamIndicator(IndicatorDefinition Definition, ExamBase Base, Func<ExamTally, double> Value)
{
    public int BaseCount(ExamTally tally) => Base == ExamBase.Enrolled ? tally.Enrolled : tally.Present;
}

/// <summary>
/// One series of files of an exam: its packages (by title), its file layouts and its indicators. The Bacalaureat has
/// two, one per session; a candidate of both sessions counts in each, never twice in one indicator.
/// </summary>
/// <param name="Required">The build fails when the latest year of a required part cannot be read (a changed layout).</param>
/// <param name="LinkedPart">The part whose file of the same year links a file that names schools by an internal number
/// to SIIIR codes through the candidate codes (<see cref="ExamSchoolCodeMap"/>); read before this one.</param>
public sealed record ExamPart(
    string Name,
    Func<string, bool> IsPackageTitle,
    IReadOnlyList<ExamLayout> Layouts,
    Func<IEnumerable<string[]>, IssueLog, string, ExamFile?> Parse,
    IReadOnlyList<ExamIndicator> Indicators,
    bool Required,
    string? LinkedPart = null);

/// <summary>What differs between the exams: the packages, the file layouts and the indicators.</summary>
public sealed record ExamSpec(
    string DatasetId,
    string Exam,
    string Title,
    string Description,
    IReadOnlyList<string> Tags,
    IReadOnlyList<string> Queries,
    IReadOnlyList<ExamPart> Parts,
    IReadOnlyList<string> Notes)
{
    public IReadOnlyList<ExamIndicator> Indicators => Parts.SelectMany(p => p.Indicators).ToList();
}
