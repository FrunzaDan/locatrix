using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Geography;

/// <summary>The geographic reference (layer 3) a build runs against: entities, matcher, and edition.</summary>
/// <param name="localityParents">
/// National locality code → code of the municipality (UAT) it belongs to. Sources often code places by locality
/// (a village, a Bucharest sector); this maps them to the published UAT.
/// </param>
public sealed class GeographyReference(
    string countryCode,
    string edition,
    string sourceUrl,
    IReadOnlyList<GeoEntity> entities,
    IReadOnlyDictionary<string, string>? localityParents = null)
{
    private readonly IReadOnlyDictionary<string, string> _localityParents =
        localityParents ?? new Dictionary<string, string>(StringComparer.Ordinal);

    public string CountryCode { get; } = countryCode;

    public string Edition { get; } = edition;

    public string SourceUrl { get; } = sourceUrl;

    public IReadOnlyList<GeoEntity> Entities { get; } = entities;

    public GeoMatcher Matcher { get; } = new(entities, RomanianGeoAliases.Create());

    public IEnumerable<GeoEntity> AtLevel(string level) => Entities.Where(e => e.Level == level);

    /// <summary>The UAT a SIRUTA code belongs to: the UAT itself, or the UAT of a locality; null when unknown.</summary>
    public GeoEntity? UatForSiruta(string siruta)
    {
        var code = siruta.Trim();
        var direct = Matcher.BySiruta(code);
        if (direct?.Level == GeoLevels.Lau)
        {
            return direct;
        }

        return _localityParents.TryGetValue(code, out var parent) && Matcher.BySiruta(parent) is { Level: GeoLevels.Lau } uat
            ? uat
            : null;
    }
}

/// <summary>Discovers the latest SIRUTA edition on data.gov.ro and builds the Romanian geography reference.</summary>
public static partial class RomanianGeographyLoader
{
    public static async Task<GeographyReference> LoadAsync(IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var packages = await ckan.PackageSearchAsync("siruta", filterQuery: null, rows: 50, ct);

        var candidates = packages
            .Where(p => p.Name.StartsWith("siruta", StringComparison.OrdinalIgnoreCase))
            .SelectMany(p => p.Resources
                .Where(r => string.Equals(r.Format, "CSV", StringComparison.OrdinalIgnoreCase))
                .Select(r => (Package: p, Resource: r, Edition: ParseEdition(r.Url))))
            .Where(c => c.Edition is not null)
            .OrderByDescending(c => c.Edition, StringComparer.Ordinal)
            .ToList();

        if (candidates.Count == 0)
        {
            throw new InvalidDataException("No SIRUTA CSV edition found on data.gov.ro.");
        }

        var latest = candidates[0];
        issues.Info("geo.edition", $"Using SIRUTA edition {latest.Edition} ({latest.Package.Name}).", latest.Resource.Url);

        var file = await raw.GetAsync("data-gov-ro", latest.Resource.Url, ct);
        var records = SirutaRegister.Parse(file.ReadAllBytes());
        var entities = SirutaRegister.ToEntities(records, issues);
        var invalid = SirutaRegister.InvalidIds(entities);
        if (invalid.Count > 0)
        {
            // Every artifact joins on these ids: never publish a geography with a malformed one (ADR-0023).
            issues.Error("geo.id_malformed", $"{invalid.Count} malformed ids: {string.Join("; ", invalid.Take(20))}.", latest.Resource.Url);
            throw new InvalidDataException($"{invalid.Count} geographic ids break the RO_<SIRUTA> contract; the geography is not published.");
        }

        var counties = entities.Count(e => e.Level == GeoLevels.Nuts3);
        var uats = entities.Count(e => e.Level == GeoLevels.Lau);
        if (counties != 42)
        {
            issues.Error(IssueCodes.SourceSchemaChanged, $"Expected 42 counties in SIRUTA, found {counties}.");
        }

        issues.Info("geo.summary", $"{counties} counties, {uats} UATs, {records.Count} SIRUTA records.");
        return new GeographyReference(SirutaRegister.CountryCode, $"SIRUTA {latest.Edition}", latest.Resource.Url, entities,
            SirutaRegister.LocalityParents(records));
    }

    /// <summary>"siruta_s1_2026.csv" → "2026-S1"; "siruta_an_2024.csv" → "2024-AN".</summary>
    public static string? ParseEdition(string url)
    {
        var m = EditionRegex().Match(url);
        return m.Success ? $"{m.Groups["year"].Value}-{m.Groups["part"].Value.ToUpperInvariant()}" : null;
    }

    [GeneratedRegex(@"siruta_(?<part>s1|s2|an)_(?<year>\d{4})\.csv", RegexOptions.IgnoreCase)]
    private static partial Regex EditionRegex();
}
