using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Tests.Core.Specs;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// ADR-0071: code hashes ignore whole-line comments and blank lines in C# files; compute caches are keyed by an analysis
/// version, their own files and the packages they use; the dry run says what a build would rerun for its code.
/// </summary>
public class StepCodeTextTests
{
    private const string Code = "namespace X;\n\npublic static class Y\n{\n    public const string Url = \"https://example.org\";\n}\n";

    [Fact]
    public void Whole_line_comments_and_blank_lines_are_not_hashed()
    {
        var commented = "// header\r\nnamespace X;\r\n\r\n/// <summary>Doc.</summary>\r\npublic static class Y\r\n{\r\n    // why\r\n\r\n    public const string Url = \"https://example.org\";\r\n      //\r\n}\r\n";

        Assert.Equal(StepCodeText.Normalized("a.cs", Code), StepCodeText.Normalized("a.cs", commented));
        Assert.Equal("namespace X;\npublic static class Y\n{\n    public const string Url = \"https://example.org\";\n}\n", StepCodeText.Normalized("a.cs", Code));
    }

    [Fact]
    public void Code_lines_count_whole_with_a_string_holding_slashes_or_a_trailing_comment()
    {
        var normal = StepCodeText.Normalized("a.cs", Code);

        Assert.NotEqual(normal, StepCodeText.Normalized("a.cs", Code.Replace("https://example.org", "https://example.org//x", StringComparison.Ordinal)));
        Assert.NotEqual(normal, StepCodeText.Normalized("a.cs", Code.Replace("\";", "\"; // a note", StringComparison.Ordinal)));
        Assert.NotEqual(normal, StepCodeText.Normalized("a.cs", Code.Replace("    public", "  public", StringComparison.Ordinal))); // indentation counts
        Assert.NotEqual(normal, StepCodeText.Normalized("a.cs", Code.Replace("{", "/* c */ {", StringComparison.Ordinal)));
        Assert.Null(StepCodeText.Normalized("Directory.Packages.props", "<!-- c -->")); // other files: byte for byte
    }

    [Fact]
    public void The_compiled_in_hashes_are_this_rule_on_every_file()
    {
        // The hashes come from the LocatrixCodeHash task in the project file; this is the same rule in C#.
        var root = Path.Combine(DatasetSpecLoaderTests.RepoRoot(), "src", "API", "LocatrixApi");
        Assert.True(StepCode.Files.Count > 300);
        Assert.All(StepCode.Files, f => Assert.True(StepCodeText.HashFile(Path.Combine(root, f.Path)) == f.Sha256, f.Path));
    }

    [Fact]
    public void An_analysis_hash_is_its_version_its_files_and_its_packages_only()
    {
        (string Path, string Sha256)[] files = [("A/Own.cs", "1"), ("A/Sub/Two.cs", "2"), ("Core/Other.cs", "3"), ("Directory.Packages.props", "4")];
        var packages = new Dictionary<string, string> { ["NetTopologySuite"] = "2.6.0", ["PureHDF"] = "2.2.0" };
        string Hash(int version = 1, (string, string)[]? f = null, Dictionary<string, string>? p = null, string runtime = "10.0") =>
            StepCode.AnalysisHash(version, ["A/"], ["NetTopologySuite"], f ?? files, p ?? packages, runtime);
        var hash = Hash();

        Assert.Equal(hash, Hash(f: [.. files[..2], ("Core/Other.cs", "changed"), ("Directory.Packages.props", "a new package line")]));
        Assert.Equal(hash, Hash(p: new() { ["NetTopologySuite"] = "2.6.0", ["PureHDF"] = "3.0.0", ["New"] = "1.0" }));
        Assert.NotEqual(hash, Hash(version: 2));
        Assert.NotEqual(hash, Hash(f: [("A/Own.cs", "changed"), .. files[1..]]));
        Assert.NotEqual(hash, Hash(f: [.. files, ("A/New.cs", "5")]));
        Assert.NotEqual(hash, Hash(p: new() { ["NetTopologySuite"] = "2.7.0" }));
        Assert.NotEqual(hash, Hash(runtime: "11.0"));
        Assert.Throws<InvalidOperationException>(() => StepCode.AnalysisHash(1, ["A/", "Gone.cs"], [], files, packages, "10.0"));
        Assert.Throws<InvalidOperationException>(() => StepCode.AnalysisHash(1, ["A/"], ["NoSuchPackage"], files, packages, "10.0"));
    }

    [Fact]
    public void The_package_versions_are_compiled_in_by_name()
    {
        Assert.Matches(@"^\d+\.\d+\.\d+", StepCode.Packages["NetTopologySuite"]);
        Assert.Matches(@"^\d+\.\d+\.\d+", StepCode.Packages["PureHDF"]);
    }

    [Fact]
    public void The_dry_run_code_check_counts_the_steps_whose_code_changed()
    {
        var at = DateTimeOffset.UnixEpoch;
        BuildStepResult Step(string id, string? code) =>
            new(id, "dataset", Locatrix.Domain.Catalog.DatasetStatus.Published, at, 0, 0, 0, []) { Inputs = code is null ? null : new StepInputs("h", at, []) { Code = code } };
        var report = new BuildReport(1, at, [Step("a", "old"), Step("b", "same"), Step("c", "old"), Step("geography", null)]);

        var changed = PipelineLog.CodeCheck(NullLogger.Instance, report, new HashSet<string> { "same" }, new HashSet<string> { "c" });

        Assert.Equal(["a", "c"], changed);
        Assert.Contains(StepCode.SharedHash, StepCode.CurrentHashes());
        Assert.Contains(StepCode.HashOf(typeof(Locatrix.BusinessLogic.Products.Ratios.RatioDatasetBuilder)), StepCode.CurrentHashes());
    }
}
