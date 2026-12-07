using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;

namespace Locatrix.Tests.Architecture;

/// <summary>
/// Generic pipeline code names no country (ADR-0032, ADR-0059): a country's codes, registers and names live in its pack,
/// <c>Countries/&lt;CC&gt;/</c>. A ratchet: the files below still do; the list may only shrink, and a file not on it fails.
/// Since wave 20 M2 the pattern also finds a country's publishers (INS, ANCPI), neighbours, heritage register and
/// country-prefixed ids (<c>"ro-…"</c>) in code lines: a generic module takes them from the pack. Comments may name
/// them as an example. Builders under <c>Countries/&lt;CC&gt;/</c> serve that country (<see cref="ICountrySpecific"/>)
/// and a pack's live layers carry its prefix.
/// </summary>
public partial class CountryNeutralityTests
{
    /// <summary>Files (from <c>src/API/LocatrixApi</c>) that still name a country outside its pack; remove a line when it no longer does.</summary>
    private static readonly HashSet<string> NotYetNeutral = new(StringComparer.Ordinal)
    {
        // Its issue texts name INS (the only source with county totals so far); Core files were comments-only in wave
        // 20a: the fix is a parameter naming the totals' source, given by the caller.
        "Locatrix.BusinessLogic/Core/Geography/LevelSums.cs",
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
    [InlineData("\"Each point is found in ANCPI's UAT polygons.\",", true)]
    [InlineData("$\"INS's population per cell\",", true)]
    [InlineData("\"Cells shared with Bulgaria or Hungary\"", true)]
    [InlineData("public const string LmiProperty = \"P1770\";", true)]
    [InlineData("public string DatasetId => \"ro-osm-health-distance\";", true)]
    [InlineData("var id = $\"ro-osm-{local}\";", true)]
    [InlineData("var level = GeoLevels.Lau;", false)]
    [InlineData("var pack = context.Country;", false)]
    [InlineData("var culture = CultureInfo.GetCultureInfo(\"ro-RO\");", false)]
    [InlineData("public static string? InsSchoolYearLabel(string period) =>", false)]
    [InlineData("properties[register.CodeKey] = codes;", false)]
    public void The_country_pattern_finds_country_names(string line, bool found) =>
        Assert.Equal(found, CountryWord().IsMatch(line));

    [Fact]
    public void Every_builder_of_a_country_folder_serves_that_country()
    {
        var builders = typeof(ICountryPack).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && t.Namespace?.StartsWith(CountriesNamespace, StringComparison.Ordinal) == true)
            .Where(t => typeof(IDatasetBuilder).IsAssignableFrom(t) || typeof(IOverlayBuilder).IsAssignableFrom(t))
            .ToList();
        var wrong = builders.Where(t => !Serves(t, t.Namespace![CountriesNamespace.Length..].Split('.')[0])).Select(t => t.FullName).ToList();

        Assert.True(builders.Count >= 50, $"only {builders.Count} builders found under Countries/");
        Assert.Empty(wrong);
    }

    [Fact]
    public void A_packs_live_layers_carry_its_prefix_and_no_former_id_is_a_current_one()
    {
        var packs = Packs();
        Assert.NotEmpty(packs);
        foreach (var pack in packs)
        {
            var ids = pack.LiveLayers.Select(l => l.Id).ToList();
            Assert.All(ids, id => Assert.True(CountryIds.BelongsTo(id, pack.Code), $"live layer {id} lacks the prefix {CountryIds.Prefix(pack.Code)}"));
            Assert.All(pack.LiveLayers.SelectMany(l => l.FormerIds ?? []), former => Assert.DoesNotContain(former, ids));
        }
    }

    private const string CountriesNamespace = "Locatrix.BusinessLogic.Countries.";

    /// <summary>
    /// Whether a builder type is <see cref="ICountrySpecific"/> for <paramref name="code"/>: its country code read from an
    /// instance made without a constructor, so the code must not depend on constructor arguments (a constant, as
    /// <c>IRomaniaSpecific</c> gives).
    /// </summary>
    private static bool Serves(Type type, string code) =>
        typeof(ICountrySpecific).IsAssignableFrom(type)
        && ((ICountrySpecific)RuntimeHelpers.GetUninitializedObject(type)).CountryCode == code;

    /// <summary>Every country pack of the backend, made with null constructor arguments (their constant members are read only).</summary>
    private static List<ICountryPack> Packs() =>
        [.. typeof(ICountryPack).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && typeof(ICountryPack).IsAssignableFrom(t))
            .Select(t => (ICountryPack)t.GetConstructors()[0].Invoke(new object?[t.GetConstructors()[0].GetParameters().Length]))];

    /// <summary>
    /// A pack's namespace; Romania's register (SIRUTA), name or code as a string literal (the one country so far); its
    /// publishers named in published texts (INS, ANCPI), its neighbours, its heritage register (LMI, P1770); or a
    /// country-prefixed id literal (<c>"ro-osm-…"</c>, not a culture name such as <c>"ro-RO"</c>).
    /// </summary>
    [GeneratedRegex("Countries\\.[A-Z]{2}\\b|Siruta|SIRUTA|Romania|\"RO\"|\\bINS\\b|ANCPI|Bulgaria|Hungary|Moldova|Serbia|Ukraine|\\bLMI\\b|P1770|\"ro-[a-z]")]
    private static partial Regex CountryWord();
}
