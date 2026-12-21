using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

/// <summary>
/// The exam and school network files' disk cache (ADR-0049, ADR-0071): what is stored from the real sample rows of the
/// parser tests is pinned per <see cref="ExamReduction.AnalysisVersion"/>, a hit gives the same tallies and issues, a
/// changed file misses it, and no candidate is in an entry (ADR-0020).
/// </summary>
public sealed class ExamReductionTests : IDisposable
{
    private const string Area = "ro-test-exam-2026";

    private static readonly ExamPart Evaluation = ExamResultsBuilder.NationalEvaluationSpec.Parts[0];
    private static readonly ExamPart Baccalaureate = ExamResultsBuilder.BaccalaureateSpec.Parts[0];

    /// <summary>The stored entries' hash for each reduction version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "924d237da0fdd74ad6751a6148cdc328292ca9aa43b7655c3962604421c05519",
    };

    // The private-schools sheet of the 2020-2021 network (SchoolDirectoryTests); the last row repeats a code elsewhere.
    private static readonly string[][] Network =
    [
        ["Cod SIRUTA unitate", "Cod SIIIR unitate"],
        ["1026", "0161202809"],
        ["1026", "0161202447"],
        ["1222", "0161202447"],
    ];

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-exam-cache-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void The_reductions_of_the_samples_are_the_ones_pinned_for_their_version()
    {
        var reduction = new ExamReduction(Cache(), new IssueLog());
        reduction.Exam("ro-golden-en", File(ExamFileParserTests.EnSheet()), Evaluation, "EN 2026");
        reduction.Exam("ro-golden-bac", File(ExamFileParserTests.BacSheet()), Baccalaureate, "Bac 2026");
        reduction.SchoolCodes("golden", File(Network), "2020-2021");
        ExamSchoolCodeMapTests.WithFiles(ExamSchoolCodeMapTests.OneToOneRows, (s2, s1) => reduction.LinkedExam("ro-golden-linked", File(s2), File(s1), "Bac 2015"));
        ExamSchoolCodeMapTests.WithFiles([.. ExamSchoolCodeMapTests.OneToOneRows, .. ExamSchoolCodeMapTests.BrokenRows],
            (s2, s1) => reduction.LinkedExam("ro-golden-broken", File(s2), File(s1), "Bac 2015"));

        // The stored values, without the entry's time and duration.
        var text = new StringBuilder();
        foreach (var area in new[] { "ro-golden-en", "ro-golden-bac", ExamReduction.NetworkAreaOf("golden", "2020-2021"), "ro-golden-linked", "ro-golden-broken" })
        {
            using var entry = JsonDocument.Parse(Entry(area));
            text.Append(entry.RootElement.GetProperty("value").GetRawText()).Append('\n');
        }

        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
        Assert.True(Pinned.TryGetValue(ExamReduction.AnalysisVersion, out var pinned),
            $"No hash pinned for AnalysisVersion {ExamReduction.AnalysisVersion}: add [{ExamReduction.AnalysisVersion}] = \"{hash}\".");
        Assert.True(pinned == hash,
            $"The reductions of the samples changed ({hash}) while AnalysisVersion is still {ExamReduction.AnalysisVersion}: " +
            "bump it and pin the new hash under the new version, in the same change (ADR-0071).");
    }

    [Fact]
    public void A_hit_gives_the_same_tallies_and_reports_the_stored_issues_again()
    {
        // C2 a second time, and a MEDIA that is not the mean of the grades: two warnings found while reading.
        var rows = ExamFileParserTests.EnSheet().ToList();
        var altered = (string[])rows[1].Clone();
        altered[19] = "9.82"; // made up: the published value is 8.82
        rows[1] = altered;
        rows.Add(rows[2]);
        var file = File(rows);
        var direct = new IssueLog();
        var expected = Evaluation.Parse(rows, direct, "EN 2026")!;

        var (first, firstIssues) = Run(r => r.Exam(Area, file, Evaluation, "EN 2026"));
        var (hit, hitIssues) = Run(r => r.Exam(Area, file, Evaluation, "EN 2026"));

        Assert.Equal(2, direct.Issues.Count);
        Assert.Contains("0 of 1 read from it, 1 read again", firstIssues[^1].Message, StringComparison.Ordinal);
        Assert.Contains("1 of 1 read from it, 0 read again", hitIssues[^1].Message, StringComparison.Ordinal);
        foreach (var (exam, issues) in new[] { (first!, firstIssues), (hit!, hitIssues) })
        {
            // Every double's bits and the schools' order, which decides the order the sums are added in.
            Assert.Equal(expected.BySchool.ToList(), exam.BySchool.ToList());
            Assert.Equal((expected.Total, expected.Rows), (exam.Total, exam.Rows));
            Assert.Equal(expected.Lacks, exam.Lacks);
            Assert.Equal(direct.Issues, issues.Where(i => i.Code != IssueCodes.CacheReused));
        }
    }

    [Fact]
    public void A_changed_file_another_label_or_another_parser_is_read_again()
    {
        var file = File(ExamFileParserTests.BacSheet());
        Run(r => r.Exam(Area, file, Baccalaureate, "Bac 2026"));

        Assert.True(Hit(r => r.Exam(Area, file, Baccalaureate, "Bac 2026")));
        Assert.False(Hit(r => r.Exam(Area, file, Baccalaureate, "Bac 2025")));
        Assert.False(Hit(r => r.Exam(Area, file, Evaluation, "Bac 2025")));
        Assert.False(Hit(r => r.Exam(Area, File([.. ExamFileParserTests.BacSheet().SkipLast(1)]), Baccalaureate, "Bac 2026")));

        // Another area (another year's file) is not read again for it.
        Run(r => r.Exam(Area, file, Baccalaureate, "Bac 2026"));
        Run(r => r.Exam("ro-test-exam-2027", file, Baccalaureate, "Bac 2027"));
        Assert.True(Hit(r => r.Exam(Area, file, Baccalaureate, "Bac 2026")));
    }

    [Fact]
    public void A_file_in_another_layout_is_remembered_as_such()
    {
        var file = File(ExamFileParserTests.EnSheet());

        Assert.Null(Run(r => r.Exam(Area, file, Baccalaureate, "Bac 2026")).Result);
        var (hit, issues) = Run(r => r.Exam(Area, file, Baccalaureate, "Bac 2026"));
        Assert.Null(hit);
        Assert.Contains("1 of 1 read from it", issues[^1].Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_link_between_two_files_is_stored_with_both_files_in_its_key()
    {
        ExamSchoolCodeMapTests.WithFiles(ExamSchoolCodeMapTests.OneToOneRows, (s2, s1) =>
        {
            var (session2, session1) = (File(s2), File(s1));
            var (first, _) = Run(r => r.LinkedExam(Area, session2, session1, "Bac 2015"));
            var (hit, issues) = Run(r => r.LinkedExam(Area, session2, session1, "Bac 2015"));

            Assert.Contains("1 of 1 read from it", issues[^1].Message, StringComparison.Ordinal);
            Assert.True(hit.Map!.IsOneToOne);
            Assert.Equal(first.Map!.Describe(), hit.Map.Describe());
            Assert.Equal(new ExamTally(3, 2, 1, 0), hit.Exam!.BySchool["3261101602"]);
            Assert.False(Hit(r => r.LinkedExam(Area, session2, session1 with { Sha256 = "another" }, "Bac 2015")));
            Assert.False(Hit(r => r.LinkedExam(Area, session2, null, "Bac 2015")));
            return 0;
        });
    }

    [Fact]
    public void School_network_codes_and_their_conflicts_come_back_from_the_cache()
    {
        var file = File(Network);
        Run(r => r.SchoolCodes("retea_scolara", file, "2020-2021"));

        var (codes, issues) = Run(r => r.SchoolCodes("retea_scolara", file, "2020-2021"));

        Assert.Equal(new Dictionary<string, string> { ["0161202809"] = "1026", ["0161202447"] = "1026" }, codes);
        Assert.Equal([IssueCodes.DuplicateObservation, IssueCodes.CacheReused], issues.Select(i => i.Code));
        Assert.Contains("1 rows repeat a SIIIR code", issues[0].Message, StringComparison.Ordinal);
        Assert.Contains("1 of 1 read from it", issues[1].Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Packages_whose_names_differ_in_punctuation_keep_an_entry_each()
    {
        // Both real: the networks of 2024-2025 and 2021-2022.
        var (a, b) = (File(Network), File([.. Network.SkipLast(1)]));
        for (var build = 0; build < 2; build++)
        {
            var (_, issues) = Run(r => (r.SchoolCodes("retea-scolara", a, "2020-2021"), r.SchoolCodes("retea-scolara-", b, "2020-2021")));
            Assert.Contains($"{build * 2} of 2 read from it", issues[^1].Message, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void An_entry_holds_no_candidate()
    {
        var rows = ExamFileParserTests.BacSheet().Select((r, i) => i == 0 ? r : [$"candidate-{i}", .. r[1..]]).ToList();
        Run(r => r.Exam(Area, File(rows), Baccalaureate, "Bac 2026"));
        Run(r => r.LinkedExam("ro-linked", File(rows), File(rows), "Bac 2026"));

        Assert.Contains("0161103495", Entry(Area), StringComparison.Ordinal);
        Assert.DoesNotContain("candidate-", Entry(Area) + Entry("ro-linked"), StringComparison.Ordinal);
    }

    [Fact]
    public void Area_names_are_plain()
    {
        Assert.Equal("ro-national-evaluation-evaluarea-nationala-2026", ExamReduction.Area("ro-national-evaluation", "Evaluarea Națională", "2026"));
    }

    private (T Result, IReadOnlyList<BuildIssue> Issues) Run<T>(Func<ExamReduction, T> read)
    {
        var issues = new IssueLog();
        var reduction = new ExamReduction(Cache(), issues);
        var result = read(reduction);
        reduction.ReportCache();
        return (result, issues.Issues);
    }

    private bool Hit<T>(Func<ExamReduction, T> read) =>
        Run(read).Issues[^1].Message.Contains("1 of 1 read from it", StringComparison.Ordinal);

    private DiskComputeCache Cache() => new(new RawStoreOptions { Directory = _dir });

    private string Entry(string area) =>
        System.IO.File.ReadAllText(Assert.Single(Directory.EnumerateFiles(Path.Combine(_dir, DiskComputeCache.Folder, area))));

    private RawFile File(IEnumerable<string[]> rows)
    {
        var path = Path.Combine(_dir, $"{Guid.NewGuid():N}.csv");
        System.IO.File.WriteAllLines(path, rows.Select(r => string.Join('\t', r)));
        return File(path);
    }

    private static RawFile File(string path) =>
        new($"https://data.gov.ro/{Path.GetFileName(path)}", path, Convert.ToHexStringLower(SHA256.HashData(System.IO.File.ReadAllBytes(path))), DateTimeOffset.UnixEpoch, FromCache: true);
}
