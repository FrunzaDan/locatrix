using System.Text.RegularExpressions;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Architecture;

/// <summary>
/// Source numbers are read through <c>Text/Numbers.TryParseFinite</c> only: <c>double.TryParse</c> (and <c>Parse</c>,
/// <c>float</c>, <c>decimal</c>) also reads "NaN" and "Infinity" in any case, whatever the NumberStyles, and a non-finite
/// value then poisons a sum, becomes a coordinate or stops the publish (audit BE-02).
/// </summary>
public partial class NumberParsingTests
{
    private const string Helper = "Core/Text/Numbers.cs";

    /// <summary>
    /// Files that may still call the framework parsers directly, each with its reason. Empty: every reader in
    /// Locatrix.BusinessLogic goes through the helper (P4's Sources/RailTimetable.cs and Timetables/ have no such call).
    /// </summary>
    private static readonly HashSet<string> Allowed = new(StringComparer.Ordinal);

    [Fact]
    public void BusinessLogic_reads_numbers_only_through_the_finite_helper()
    {
        var root = Path.Combine(RepoPaths.Root, "src", "API", "LocatrixApi", "Locatrix.BusinessLogic");
        var offenders = Directory.EnumerateFiles(root, "*.cs", SearchOption.AllDirectories)
            .Select(f => Path.GetRelativePath(root, f).Replace('\\', '/'))
            .Where(f => !f.StartsWith("bin/", StringComparison.Ordinal) && !f.StartsWith("obj/", StringComparison.Ordinal))
            .Where(f => f != Helper && !Allowed.Contains(f))
            .SelectMany(f => File.ReadLines(Path.Combine(root, f)).Select((line, i) => (f, line, i)))
            .Where(x => FrameworkParse().IsMatch(x.line))
            .Select(x => $"{x.f}:{x.i + 1}: {x.line.Trim()}")
            .ToList();

        Assert.True(File.Exists(Path.Combine(root, Helper)));
        Assert.Empty(offenders);
    }

    [Theory]
    [InlineData("double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var v)", true)]
    [InlineData("!float.TryParse(t, out _)", true)]
    [InlineData("decimal.Parse(text)", true)]
    [InlineData("Double.TryParse(text, out var v)", true)]
    [InlineData("Numbers.TryParseFinite(text, out var v)", false)]
    [InlineData("long.TryParse(text, out var v)", false)]
    [InlineData("JsonDocument.TryParseValue(ref reader, out var parsed)", false)]
    public void The_check_finds_the_framework_parsers(string line, bool found) =>
        Assert.Equal(found, FrameworkParse().IsMatch(line));

    [GeneratedRegex(@"\b(double|float|decimal|Double|Single|Decimal)\.(Try)?Parse\(", RegexOptions.CultureInvariant)]
    private static partial Regex FrameworkParse();
}
