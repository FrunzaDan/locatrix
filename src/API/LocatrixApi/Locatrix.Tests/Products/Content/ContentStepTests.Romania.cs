using System.Text.Json;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Domain.Content;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Content;

/// <summary>Romania's own example questions: they ask and point, and the published catalog has what they name.</summary>
public partial class ContentStepTests
{
    /// <summary>
    /// Romania's examples as editors keep them (moved from the web app's specs with the examples, ADR-0063): every theme
    /// has examples; the 45° line exactly for the two-source theme, in 2D and without a % change; no view twice; enough
    /// hard questions, in 2D and 3D, each saying it is about places, not people; ask and point (no coefficient or
    /// percentage in any text, in any language); at least 10 Groups examples (ADR-0145: fewer and better), a categorical grouping with its period.
    /// </summary>
    [Fact]
    public void Romanias_examples_ask_and_point_and_cover_every_theme()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]);
        var all = ContentFiles.Read<CorrelationsContentFile>(files[1]).Correlations;
        var groups = ContentFiles.Read<GroupsContentFile>(files[2]).Groups;
        var gaps = ContentFiles.Read<GapsContentFile>(files[3]).Gaps;
        var themes = typeof(CorrelationThemes).GetFields().Select(f => (string)f.GetRawConstantValue()!).ToList();

        Assert.All(all, e => Assert.Contains(e.Theme, themes));
        Assert.All(themes, t => Assert.True(all.Count(e => e.Theme == t) >= 2, t));
        Assert.All(all, e => Assert.Equal(e.Theme == CorrelationThemes.TwoSources, e.Line == CorrelationLines.Identity));
        Assert.All(all.Where(e => e.Line is not null), e => Assert.True(e.Z is null && e.YFrom is null && e.XFrom is null, e.Id));
        var views = all.Select(e => JsonSerializer.Serialize(new { e.X, e.Y, e.Z, e.Level, e.YFrom, e.XFrom })).ToList();
        Assert.Equal(views.Count, views.Distinct(StringComparer.Ordinal).Count());
        var hard = all.Where(e => e.Theme == CorrelationThemes.HardQuestions).ToList();
        Assert.True(hard.Count >= 8);
        Assert.Contains(hard, e => e.Z is null);
        Assert.Contains(hard, e => e.Z is not null);
        Assert.All(hard, e => Assert.Contains(e.Caveats ?? [], c => c["en"].Contains("places, not people", StringComparison.OrdinalIgnoreCase)));
        var texts = all.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats ?? []))
            .Concat(groups.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats ?? [])))
            .Concat(gaps.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats ?? [])));
        Assert.All(texts.SelectMany(t => t.Values), t => Assert.DoesNotMatch(@"(\br|ρ|R²)\s*[=≈<>]|\d\s*%", t));
        Assert.True(groups.Count >= 10);
        Assert.All(groups.Where(g => g.ByIndicator is not null), g => Assert.Matches(@"^\d{4}", g.ByIndicator!.Period));
        Assert.All(gaps, e => Assert.Contains(e.Theme, themes));
        Assert.All(gaps, e => Assert.NotEmpty(e.Caveats ?? []));
        var gapViews = gaps.Select(e => JsonSerializer.Serialize(new { e.Indicator, e.Level, e.CatchUp, e.Measure, e.Period, e.From, e.Change })).ToList();
        Assert.Equal(gapViews.Count, gapViews.Distinct(StringComparer.Ordinal).Count());
    }

    /// <summary>
    /// Romania's Gaps examples (ADR-0145, each measured in Research 19): every one names a published, ranked indicator at a
    /// level its dataset is published at, so the content step keeps them all, in the order of the file.
    /// </summary>
    [Fact]
    public void Romanias_gaps_examples_name_published_ranked_indicators()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]).Where(f => ContentFiles.NameOf(f) == ContentFiles.Gaps).ToList();
        var store = new Store();

        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], files).Run(RepoPaths.Catalog.Datasets, BuildTime);

        Assert.Empty(result.Issues);
        var examples = Read<ContentExamplesArtifact>(store, "content/RO.examples.ro.json");
        Assert.Equal(
            ["net-pay-counties", "gdp-per-inhabitant-counties-spread", "employees-per-1000-counties-catch-up", "doctors-counties-spread", "sewers-counties-gap",
             "own-revenue-excl-income-tax-spread", "life-expectancy-counties-gap", "infant-mortality-regions-gap", "bac-pass-rate-counties-gap",
             "evaluation-score-counties-catch-up", "town-streets-modernised-spread"],
            examples.Gaps!.Select(e => e.Id));
        Assert.Empty(examples.Correlations);
        Assert.Equal("Recuperează județele cu cel mai mic PIB pe locuitor?", examples.Gaps!.Single(e => e.Id == "gdp-per-inhabitant-counties-spread").Title);
    }
}
