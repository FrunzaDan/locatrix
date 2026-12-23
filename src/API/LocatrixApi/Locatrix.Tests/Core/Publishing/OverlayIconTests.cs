using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>The icons an overlay names for its features (<see cref="OverlayStyle.Icon"/>, <see cref="OverlayCategory.Icon"/>).</summary>
public partial class OverlayIconTests
{
    private static OverlayDraft Draft(string? icon, string? ofCategory) => new(
        "aa-stops", "Stops", "", Categories.Transport, OverlayGeometry.Point, [], "2024",
        [new OverlayProperty("kind", "Kind", OverlayPropertyKind.Text)],
        new OverlayStyle(ColorBy: "kind", Categories: [new("a", "A", Icon: ofCategory), new("b", "B")], Icon: icon),
        [], DateTimeOffset.UnixEpoch, null, [], 5);

    [Theory]
    [InlineData(null, null)]
    [InlineData("local_parking", null)]
    [InlineData(null, "ev_station")]
    public void A_layer_and_its_categories_may_name_an_icon(string? icon, string? ofCategory) =>
        OverlayStyleChecks.Validate(Draft(icon, ofCategory));

    [Theory]
    [InlineData("Parking", null, "of the layer")]
    [InlineData("local-parking", null, "of the layer")]
    [InlineData("tram\n", null, "of the layer")]
    [InlineData("tram", "", "of category 'a'")]
    public void Anything_else_fails_the_overlay_by_name(string? icon, string? ofCategory, string where)
    {
        var problem = Assert.Throws<InvalidDataException>(() => OverlayStyleChecks.Validate(Draft(icon, ofCategory))).Message;
        Assert.StartsWith("Overlay aa-stops: the icon '", problem, StringComparison.Ordinal);
        Assert.Contains(where, problem, StringComparison.Ordinal);
    }

    /// <summary>The web app ignores an icon it does not have, so a misspelt one would only show as a plain point.</summary>
    [Fact]
    public void The_web_app_has_every_icon_the_points_files_name()
    {
        var config = Path.Combine(RepoPaths.Root, "src", "UI", "src", "app", "core", "config");
        string[] tables = ["icons.constants.ts", "icons-more.constants.ts"];
        var known = tables
            .SelectMany(file => TableKeyRegex().Matches(File.ReadAllText(Path.Combine(config, file))))
            .Select(m => m.Groups[1].Value)
            .ToHashSet(StringComparer.Ordinal);
        Assert.Contains("check", known);

        var named = DatasetSpecs.Embedded.Of<PointsSpec>()
            .SelectMany(s => (s.Style.Categories ?? []).Select(c => c.Icon).Prepend(s.Style.Icon).OfType<string>().Select(icon => (s.Id, icon)))
            .ToList();
        Assert.NotEmpty(named);
        Assert.DoesNotContain(named, n => !known.Contains(n.icon));
    }

    [GeneratedRegex("^  ([a-z][a-z0-9_]*):", RegexOptions.Multiline)]
    private static partial Regex TableKeyRegex();
}
