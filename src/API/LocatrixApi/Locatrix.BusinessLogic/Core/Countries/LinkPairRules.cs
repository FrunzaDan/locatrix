namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// What the country pack leaves out of the links step beyond the same-measure families (ADR-0096,
/// <see cref="ICountryPack.LinkPairRules"/>). Only the links step reads it: the indicators stay published, and every
/// other view (Correlation, the Relations tab) still offers them. A Core record, so a pack declares its rules without
/// using the <c>Products/Links</c> module that reads them.
/// </summary>
public sealed record LinkPairRules
{
    /// <summary>No rule: every tested indicator, every pair.</summary>
    public static LinkPairRules None { get; } = new();

    /// <summary>Indicators the links step never tests.</summary>
    public IReadOnlyList<LinkFamilyMember> NotTested { get; init; } = [];

    /// <summary>Shares of small groups: an indicator is not tested while its national value is under the bound.</summary>
    public IReadOnlyList<LinkMinimumShare> MinimumShares { get; init; } = [];

    /// <summary>Indicators whose values must be recent within their dataset (a candidate's last election).</summary>
    public IReadOnlyList<LinkRecency> Recent { get; init; } = [];

    /// <summary>
    /// What some indicators are tested against, and nothing else, even inside one category. An indicator restricted by
    /// several pairings meets the partners of each. Every pairing keeps its own number of links per indicator and per pair
    /// of categories, beside the level's cap, so it is not crowded out by stronger links of other topics; a link is over the
    /// number per indicator only when both of its sides are.
    /// </summary>
    public IReadOnlyList<LinkPairing> Pairings { get; init; } = [];

    /// <summary>
    /// Indicators of one kind that are never set against each other (two features of nature, ADR-0144; deaths and life
    /// expectancy, ADR-0145), though each is tested against everything else. As <see cref="ICountryPack.LinkFamilies"/>, but read by the links step only.
    /// </summary>
    public IReadOnlyList<LinkFamily> NotTogether { get; init; } = [];

    /// <summary>
    /// Near-copies (ADR-0144): one measure for two populations, sexes, age bands or units. Of the links between one group and
    /// another group or indicator only the strongest is kept. The first group that names an indicator holds it.
    /// </summary>
    public IReadOnlyList<LinkFamily> NearCopies { get; init; } = [];

    /// <summary>Which topics an indicator of a sensitivity is tested against (ADR-0144), beside its pairings.</summary>
    public IReadOnlyList<LinkTopics> Topics { get; init; } = [];

    /// <summary>The most years between the two sides' periods, at the closest years they have (ADR-0101); null: no limit.</summary>
    public int? MaxYearsApart { get; init; }
}

/// <summary>Indicators whose national value must reach a bound to be tested (a census group's share of the residents, a party's share of the vote).</summary>
/// <param name="AtLeast">The bound, in the indicators' own unit (per cent).</param>
public sealed record LinkMinimumShare(IReadOnlyList<LinkFamilyMember> Members, double AtLeast);

/// <summary>Indicators of one sensitivity are tested only against datasets of these catalog categories (and their partners in a <see cref="LinkPairing"/>).</summary>
/// <param name="Sensitivity">A catalog sensitivity (<c>identity</c>): the indicator's own, whatever its dataset's category.</param>
public sealed record LinkTopics(string Sensitivity, IReadOnlyList<string> Categories);

/// <summary>Indicators tested only when their latest period is close to the newest one of their dataset at the level.</summary>
/// <param name="YearsBehind">The most years an indicator's latest period may lie before the dataset's newest.</param>
/// <param name="EveryPeriod">Tested at each yearly period of that window, not only at the latest: two elections a year
/// apart are two results, and a candidate of both is judged on each.</param>
public sealed record LinkRecency(IReadOnlyList<LinkFamilyMember> Members, int YearsBehind, bool EveryPeriod = false);

/// <summary>
/// Indicators tested only against their partners (a party's share of the vote against the level of education). The
/// partners stay free to pair with everything else, unless another pairing restricts them.
/// </summary>
/// <param name="Id">Kebab-case key ("vote-education").</param>
/// <param name="SamePeriod">Both sides must be of one period (the voters' age and the vote of one election); each period
/// then keeps its own number of links.</param>
/// <param name="PartnersAtLeast">The national value (per cent) a partner needs in this pairing; null: no bound. The
/// partner's other pairs are not affected.</param>
public sealed record LinkPairing(
    string Id, IReadOnlyList<LinkFamilyMember> Restricted, IReadOnlyList<LinkFamilyMember> Partners, bool SamePeriod = false, double? PartnersAtLeast = null);
