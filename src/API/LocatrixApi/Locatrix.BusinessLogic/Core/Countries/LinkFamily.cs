namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// A same-measure family the country pack declares for the links step (<see cref="ICountryPack.LinkFamilies"/>):
/// indicators that are one measure seen twice or are linked by definition (population age shares and voters' age shares,
/// APIA farmland and land-use shares). A pair whose two sides are in one family is left out and counted. A Core record,
/// so a pack declares its families without using the <c>Products/Links</c> module that reads them.
/// </summary>
/// <param name="Id">Kebab-case key, for the build report ("age-structure").</param>
public sealed record LinkFamily(string Id, IReadOnlyList<LinkFamilyMember> Members)
{
    /// <summary>The ids of the families an indicator is in (none for most).</summary>
    public static IReadOnlySet<string> Of(IEnumerable<LinkFamily> families, string datasetId, string indicatorId)
    {
        ArgumentNullException.ThrowIfNull(families);
        return families.Where(f => f.Members.Any(m => m.Matches(datasetId, indicatorId))).Select(f => f.Id).ToHashSet(StringComparer.Ordinal);
    }
}

/// <summary>
/// Indicators of a family: a dataset id and an indicator id, each exact or with one wildcard at its start or end
/// (<c>*_share</c>, <c>share_*</c>, <c>ro-voters-age-sex-*</c>); <c>*</c> alone is every id.
/// </summary>
public sealed record LinkFamilyMember(string DatasetId, string IndicatorId)
{
    public bool Matches(string datasetId, string indicatorId) => Pattern(DatasetId, datasetId) && Pattern(IndicatorId, indicatorId);

    /// <summary>Exact, <c>prefix*</c>, <c>*suffix</c> or <c>*</c>.</summary>
    public static bool Pattern(string pattern, string id)
    {
        ArgumentNullException.ThrowIfNull(pattern);
        ArgumentNullException.ThrowIfNull(id);
        return pattern switch
        {
            "*" => true,
            [.. var prefix, '*'] => id.StartsWith(prefix, StringComparison.Ordinal),
            ['*', .. var suffix] => id.EndsWith(suffix, StringComparison.Ordinal),
            _ => pattern == id,
        };
    }
}
