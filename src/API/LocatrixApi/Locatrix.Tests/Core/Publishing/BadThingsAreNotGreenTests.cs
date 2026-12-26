using System.Text.RegularExpressions;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>
/// ADR-0097, on the published catalog: an indicator whose name says something bad (deaths, divorces, losses,
/// unemployment) has a direction, so more of it is never drawn green. A new one fails here until its spec or builder says
/// <c>lower-is-better</c>, or it is listed below with the reason why neither side is better.
/// </summary>
[Trait("Category", "PublishedData")]
public partial class BadThingsAreNotGreenTests
{
    /// <summary>Indicators the words catch but that measure nothing bad.</summary>
    private static readonly Dictionary<string, string> Neutral = new(StringComparer.Ordinal)
    {
        ["ro-census-2021-activity/inactive_population"] = "counts children, pupils and pensioners too",
        ["ro-local-budget-county-council-1999-2005/arrears_subsidies_1999"] = "money received to settle arrears",
        ["ro-local-budget-uat-1999-2005/arrears_subsidies_1999"] = "money received to settle arrears",
        ["ro-population-projections-nuts3/projected_population_lower_mortality"] = "a projected population: lower mortality names the assumption",
    };

    [Fact]
    public void Every_indicator_named_after_something_bad_has_a_direction()
    {
        var green = RepoPaths.Catalog.Datasets
            .SelectMany(d => d.Indicators.Select(i => (Key: $"{d.Id}/{i.Id}", Indicator: i)))
            // Identity, civic and category values are never drawn better or worse (ADR-0048); crime and justice are (ADR-0098).
            .Where(x => x.Indicator is { Direction: null, Sensitivity: null or IndicatorSensitivity.Justice, Categories: null } && !Neutral.ContainsKey(x.Key) && BadWords().IsMatch(x.Indicator.Name))
            .Select(x => $"{x.Key}: {x.Indicator.Name}");
        Assert.Empty(green);
    }

    [Theory]
    [InlineData("Divorces", true)]
    [InlineData("Net loss of firms seated here (MF statements)", true)]
    [InlineData("Active enterprises: Water supply; sewerage, waste management", false)]
    [InlineData("Own revenue without the income-tax shares", false)]
    public void The_words_catch_what_is_bad_and_not_its_neighbours(string name, bool bad) => Assert.Equal(bad, BadWords().IsMatch(name));

    [GeneratedRegex(
        @"\b(deaths?|mortality|divorces?|unemploy\w*|loss(es)?|debts?|arrears|insolven\w*|bankrupt\w*|accidents?|fires?|illitera\w*|poverty|deprivation|struck off|removed from the register|not accredited|early leavers|NEET|heat waves?|hot days|dry spells?|earthquakes?|emigrants?|inactive|floods?|victims?|homicides?|assaults?|robber(y|ies)|burglar(y|ies)|thefts?|offences?|convicted|degraded|pollut\w*)\b",
        RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex BadWords();
}
