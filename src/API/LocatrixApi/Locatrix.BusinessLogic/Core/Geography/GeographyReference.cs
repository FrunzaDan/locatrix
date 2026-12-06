using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>
/// The geographic reference (layer 3) a build runs against: entities, matcher, and edition. A country pack's loader
/// builds it from the national register (ADR-0032).
/// </summary>
/// <param name="localityParents">
/// National locality code → local code of the municipality (LAU) it belongs to. Sources often code places by locality
/// (a village, a city district); this maps them to the published municipality.
/// </param>
/// <param name="aliases">The country's known irregular spellings of place names, for the matcher.</param>
/// <param name="sourceIds">The catalog source ids of the register the entities come from, for the credits of <c>entities.json</c>.</param>
/// <param name="codeSchemes">
/// The pack's code schemes in published order (<see cref="Countries.ICountryPack.CodeSchemes"/>, ADR-0063); every
/// entity's codes must be in that order, each once, or the constructor throws. Null: not checked (small test fixtures).
/// </param>
/// <param name="localCodeScheme">
/// The scheme of the national local code (<see cref="Countries.ICountryPack.LocalCodeScheme"/>); null: no local codes.
/// </param>
public sealed class GeographyReference(
    string countryCode,
    string edition,
    string sourceUrl,
    IReadOnlyList<GeoEntity> entities,
    IReadOnlyDictionary<string, string>? localityParents = null,
    IReadOnlyDictionary<(string Level, string Key), string>? aliases = null,
    IReadOnlyList<string>? sourceIds = null,
    IReadOnlyList<string>? codeSchemes = null,
    string? localCodeScheme = null)
{
    private readonly IReadOnlyDictionary<string, string> _localityParents =
        localityParents ?? new Dictionary<string, string>(StringComparer.Ordinal);

    public string CountryCode { get; } = countryCode;

    public string Edition { get; } = edition;

    public string SourceUrl { get; } = sourceUrl;

    /// <summary>The catalog source ids of the register (ADR-0025 amendment: the credits of <c>entities.json</c>).</summary>
    public IReadOnlyList<string> SourceIds { get; } = sourceIds ?? [];

    public IReadOnlyList<GeoEntity> Entities { get; } = CheckedCodes(entities, codeSchemes);

    /// <summary>The scheme of the national local code; null when the country has none.</summary>
    public string? LocalCodeScheme { get; } = localCodeScheme;

    public GeoMatcher Matcher { get; } = new(entities, aliases, localCodeScheme);

    /// <summary>The place's national local code (<see cref="LocalCodeScheme"/>); null when it has none.</summary>
    public string? LocalCodeOf(GeoEntity entity)
    {
        ArgumentNullException.ThrowIfNull(entity);
        return LocalCodeScheme is { } scheme ? entity.Codes.Code(scheme) : null;
    }

    private static IReadOnlyList<GeoEntity> CheckedCodes(IReadOnlyList<GeoEntity> entities, IReadOnlyList<string>? schemes)
    {
        if (schemes is not null && GeoCodes.Problems(entities, schemes) is { Count: > 0 } problems)
        {
            // Every published file lists a place's codes in the pack's order (ADR-0063): never publish another order.
            throw new InvalidDataException(
                $"{problems.Count} places break the code schemes ({string.Join(", ", schemes)}): {string.Join("; ", problems.Take(10))}.");
        }

        return entities;
    }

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
