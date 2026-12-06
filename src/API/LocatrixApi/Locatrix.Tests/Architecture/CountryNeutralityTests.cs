using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;

namespace Locatrix.Tests.Architecture;

/// <summary>
/// Generic pipeline code names no country (ADR-0032, ADR-0059): a country's codes, registers and names live in its pack,
/// <c>Countries/&lt;CC&gt;/</c>. A ratchet: the files below still do (most are Romanian sources that move into
/// <c>Countries/RO/</c> with the module layout); the list may only shrink, and a file not on it fails.
/// </summary>
public partial class CountryNeutralityTests
{
    /// <summary>Files (from <c>src/API/LocatrixApi</c>) that still name a country outside its pack; remove a line when it no longer does.</summary>
    private static readonly HashSet<string> NotYetNeutral = new(StringComparer.Ordinal)
    {
    };

    [Fact]
    public void Generic_pipeline_code_names_no_country()
    {
        var offenders = SourceFiles.Of("Locatrix.BusinessLogic")
            .Where(f => !f.StartsWith("Locatrix.BusinessLogic/Countries/", StringComparison.Ordinal))
            .Where(f => f != StepCode.ModuleList) // the list of every module, packs included (ADR-0059), by design
            .Where(f => !NotYetNeutral.Contains(f))
            .SelectMany(f => SourceFiles.CodeLines(f).Where(l => CountryWord().IsMatch(l)).Select(l => $"{f}: {l.Trim()}"))
            .ToList();

        Assert.Empty(offenders);
    }

    [Theory]
    [InlineData("using Locatrix.BusinessLogic.Countries.RO;", true)]
    [InlineData("var id = SirutaRegister.UatId(code);", true)]
    [InlineData("public string CountryCode => \"RO\";", true)]
    [InlineData("const string File = \"Romania\";", true)]
    [InlineData("var level = GeoLevels.Lau;", false)]
    [InlineData("var pack = context.Country;", false)]
    public void The_country_pattern_finds_country_names(string line, bool found) =>
        Assert.Equal(found, CountryWord().IsMatch(line));

    /// <summary>A pack's namespace, or Romania's register (SIRUTA), name or code as a string literal (the one country so far).</summary>
    [GeneratedRegex("Countries\\.[A-Z]{2}\\b|Siruta|SIRUTA|Romania|\"RO\"")]
    private static partial Regex CountryWord();
}
