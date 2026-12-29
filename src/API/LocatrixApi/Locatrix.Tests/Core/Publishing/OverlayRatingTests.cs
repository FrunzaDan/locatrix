using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>Categories a cited standard ranks from bad to good (<see cref="OverlayCategory.Rating"/>, ADR-0140).</summary>
public class OverlayRatingTests
{
    private static OverlayDraft Draft(OverlayStyle style) => new(
        "aa-waters", "Waters", "", Categories.Environment, OverlayGeometry.Line, [], "2020",
        [new OverlayProperty("status", "Status", OverlayPropertyKind.Text)], style, [], DateTimeOffset.UnixEpoch, null, [], 5);

    [Fact]
    public void Every_category_may_be_rated_from_worst_to_best() =>
        OverlayStyleChecks.Validate(Draft(new OverlayStyle("status", [new("good", "Good", Rating: 2), new("bad", "Bad", Rating: -2)])));

    public static TheoryData<OverlayStyle> Wrong => new()
    {
        new OverlayStyle("status", [new("good", "Good", Rating: 1), new("other", "Other")]),
        new OverlayStyle("status", [new("good", "Good", Rating: 3)]),
        new OverlayStyle("status", [new("good", "Good", Severity: 1, Rating: 1)]),
        new OverlayStyle("status", [new("good", "Good", Rating: 1)], Hue: OverlayHue.Green),
        new OverlayStyle(null, [new("good", "Good", Rating: 1)]),
    };

    [Theory]
    [MemberData(nameof(Wrong))]
    public void Anything_else_fails(OverlayStyle style) =>
        Assert.Contains("ratings must be", Assert.Throws<InvalidDataException>(() => OverlayStyleChecks.Validate(Draft(style))).Message, StringComparison.Ordinal);
}
