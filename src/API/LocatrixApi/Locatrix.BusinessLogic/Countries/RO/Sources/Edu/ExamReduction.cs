using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>An exam file's tallies per school (null: another layout) and the issues found while reading it.</summary>
public sealed record StoredExam(ExamFile? Exam, IReadOnlyList<BuildIssue> Issues);

/// <summary>
/// A file read through the file of another part (<see cref="ExamSchoolCodeMap"/>): the link per school number (null: not
/// that layout) and, when it is one-to-one, the tallies.
/// </summary>
public sealed record StoredLinkedExam(ExamSchoolCodeMap? Map, ExamFile? Exam, IReadOnlyList<BuildIssue> Issues);

/// <summary>A school network file's SIIIR code → SIRUTA code (public institutions) and the issues found while reading it.</summary>
public sealed record StoredSchoolCodes(IReadOnlyDictionary<string, string> Codes, IReadOnlyList<BuildIssue> Issues);

/// <summary>
/// The exam and school network files read once each and kept in the disk cache (<see cref="ReducedCache"/>, ADR-0049,
/// ADR-0071): one area per file, so a new year's file is the only one read. An entry holds counts per school, never a
/// candidate's row or code (ADR-0020). Placing schools, the minimum of <see cref="ExamResultsBuilder.MinCandidates"/>,
/// rates and rounding run in every build, after it: the counts of small schools stay in <c>data/raw/_computed</c>, on
/// the machine that holds the source files.
/// </summary>
public sealed class ExamReduction(IComputeCache? cache, IssueLog issues)
{
    /// <summary>
    /// The reduction's version in its cache keys (ADR-0071): bump it in the same change as anything that may change the
    /// tallies, the codes or the issues (and add the new pinned hash in <c>ExamReductionTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>The area prefix of the school networks, which both exam datasets read (steps run one after the other).</summary>
    public const string NetworkArea = "ro-school-network-codes";

    /// <summary>
    /// The code that decides an entry. An <see cref="ExamPart.Parse"/> belongs in <c>ExamFileParser.cs</c>: the specs file
    /// (indicators, notes) is not here, so editing it reads nothing again.
    /// </summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/Edu/ExamReduction.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Edu/ExamFileParser.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Edu/ExamModels.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Edu/ExamSchoolCodeMap.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Edu/ExamTables.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Edu/SchoolDirectory.cs",
        "Locatrix.BusinessLogic/Core/Formats/CsvReader.cs",
        "Locatrix.BusinessLogic/Core/Formats/OdsReader.cs",
        "Locatrix.BusinessLogic/Core/Formats/XlsxReader.cs",
        "Locatrix.BusinessLogic/Core/Text/",
    ];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, []);

    private readonly IssueLog _cacheIssues = new();
    private int _entries;
    private int _reduced;

    /// <summary>
    /// The tallies of an exam file, or null when it has none of the part's layouts. <paramref name="label"/> is in the
    /// key because the stored issues name it.
    /// </summary>
    public ExamFile? Exam(string area, RawFile file, ExamPart part, string label)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(part);
        var stored = Get(area, [file.Sha256, $"parser {part.Parse.Method.Name}", $"label {label}"], log =>
            new StoredExam(ExamTables.Read(file.Path).Select(rows => part.Parse(rows, log, label)).FirstOrDefault(e => e is not null), log.Issues));
        issues.Replay(stored.Issues);
        return stored.Exam;
    }

    /// <summary>
    /// A file whose schools are internal numbers, linked through <paramref name="linked"/> (null: that file could not be
    /// read). Its issues are the caller's to report (<see cref="IssueLog.Replay"/>), after what it says about the link.
    /// </summary>
    public StoredLinkedExam LinkedExam(string area, RawFile file, RawFile? linked, string label)
    {
        ArgumentNullException.ThrowIfNull(file);
        return Get(area, [file.Sha256, $"linked {linked?.Sha256 ?? "none"}", $"label {label}"], log =>
        {
            foreach (var table in ExamTables.Read(file.Path))
            {
                if (ExamSchoolCodeMap.Link(table, linked is null ? [] : ExamTables.Read(linked.Path)) is not { } map)
                {
                    continue;
                }

                var schools = map.IsOneToOne ? map.OneToOne : null;
                var exam = schools is null ? null
                    : ExamTables.Read(file.Path).Select(rows => ExamFileParser.ParseBaccalaureate(rows, log, label, schools)).FirstOrDefault(e => e is not null);
                return new StoredLinkedExam(map, exam, log.Issues);
            }

            return new StoredLinkedExam(null, null, log.Issues);
        });
    }

    /// <summary>The codes of every sheet of a school network file; the first locality of a code is kept.</summary>
    public IReadOnlyDictionary<string, string> SchoolCodes(string package, RawFile file, string schoolYear)
    {
        ArgumentNullException.ThrowIfNull(file);
        var stored = Get(NetworkAreaOf(package, schoolYear), [file.Sha256, $"label {schoolYear}"], log =>
        {
            var codes = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var table in ExamTables.Read(file.Path))
            {
                foreach (var (code, siruta) in SchoolDirectory.ReadCodes(table, log, schoolYear))
                {
                    codes.TryAdd(code, siruta);
                }
            }

            return new StoredSchoolCodes(codes, log.Issues);
        });
        issues.Replay(stored.Issues);
        return stored.Codes;
    }

    /// <summary>One line for the build report on where the entries came from (a line per file would drown the rest); unreadable entries one by one.</summary>
    public void ReportCache()
    {
        issues.Replay(_cacheIssues.Issues.Where(i => i.Severity != IssueSeverity.Info));
        if (cache is not null && _entries > 0)
        {
            issues.Info(IssueCodes.CacheReused,
                $"Source files reduced once each to counts per school and kept in the disk cache: {_entries - _reduced} of {_entries} read from it, {_reduced} read again (ADR-0049).");
        }
    }

    /// <summary>A cache area name of <paramref name="parts"/>: lower case without diacritics, '-' between words.</summary>
    public static string Area(params string[] parts) =>
        string.Join('-', parts.Select(p => NameNormalizer.Key(p).ToLowerInvariant().Replace(' ', '-')));

    /// <summary>
    /// A school network package's area: its school year and the start of its name's hash, because two packages' names
    /// differ in punctuation only ("retea-scolara" of 2024-2025, "retea-scolara-" of 2021-2022).
    /// </summary>
    public static string NetworkAreaOf(string package, string schoolYear)
    {
        ArgumentNullException.ThrowIfNull(package);
        return Area(NetworkArea, schoolYear, Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(package)))[..8]);
    }

    private T Get<T>(string area, IReadOnlyList<string> inputs, Func<IssueLog, T> reduce)
        where T : class
    {
        _entries++;
        return ReducedCache.GetOrCompute(cache, area, ReducedCache.Key(CodeHash, inputs), () =>
        {
            _reduced++;
            var log = new IssueLog();
            try
            {
                return reduce(log);
            }
            catch
            {
                // Nothing is stored; what was found before the failure is still reported.
                issues.Replay(log.Issues);
                throw;
            }
        }, _cacheIssues);
    }
}
