using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Geography;

/// <summary>
/// The geographic reference (layer 3) a build runs against: entities, matcher, and edition. A country pack's loader
/// builds it from the national register (ADR-0032).
/// </summary>
/// <param name="localityParents">
/// National locality code → local code of the municipality (LAU) it belongs to. Sources often code places by locality
/// (a village, a city district); this maps them to the published municipality.
/// </param>
/// <param name="aliases">The country's known irregular spellings of place names, for the matcher.</param>
public sealed class GeographyReference(
    string countryCode,
    string edition,
    string sourceUrl,
    IReadOnlyList<GeoEntity> entities,
    IReadOnlyDictionary<string, string>? localityParents = null,
    IReadOnlyDictionary<(string Level, string Key), string>? aliases = null)
{
    private readonly IReadOnlyDictionary<string, string> _localityParents =
        localityParents ?? new Dictionary<string, string>(StringComparer.Ordinal);

    public string CountryCode { get; } = countryCode;

    public string Edition { get; } = edition;

    public string SourceUrl { get; } = sourceUrl;

    public IReadOnlyList<GeoEntity> Entities { get; } = entities;

    public GeoMatcher Matcher { get; } = new(entities, aliases);

    public IEnumerable<GeoEntity> AtLevel(string level) => Entities.Where(e => e.Level == level);

    /// <summary>
    /// The municipality (LAU) a national local code belongs to: the municipality itself, or the municipality of a
    /// locality; null when unknown.
    /// </summary>
    public GeoEntity? MunicipalityOf(string localCode)
    {
        ArgumentNullException.ThrowIfNull(localCode);
        var code = localCode.Trim();
        var direct = Matcher.ByLocalCode(code);
        if (direct?.Level == GeoLevels.Lau)
        {
            return direct;
        }

        return _localityParents.TryGetValue(code, out var parent) && Matcher.ByLocalCode(parent) is { Level: GeoLevels.Lau } uat
            ? uat
            : null;
    }
}
