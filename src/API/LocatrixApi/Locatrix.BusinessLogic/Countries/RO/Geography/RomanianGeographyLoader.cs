using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>
/// Discovers the latest SIRUTA edition on data.gov.ro and builds the Romanian geography reference: counties and UATs
/// from <see cref="SirutaRegister"/>, ids checked (ADR-0023), the county count checked, and Romanian name aliases.
/// </summary>
public static partial class RomanianGeographyLoader
{
    /// <summary>41 counties and Bucharest: any other count means the register's layout changed.</summary>
    public const int ExpectedCounties = 42;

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
        var sirutaEntities = SirutaRegister.ToEntities(records, issues);
        // The development regions (NUTS 2, ADR-0035) follow the country, coarse first; built from the counties' NUTS codes.
        var regions = DevelopmentRegions.Entities([.. sirutaEntities.Where(e => e.Level == GeoLevels.Nuts3)], issues);
        IReadOnlyList<GeoEntity> entities = [.. sirutaEntities.Take(1), .. regions, .. DevelopmentRegions.WithRegions(sirutaEntities, regions).Skip(1)];
        var invalid = SirutaRegister.InvalidIds(entities);
        if (invalid.Count > 0)
        {
            // Every artifact joins on these ids: never publish a geography with a malformed one (ADR-0023).
            issues.Error("geo.id_malformed", $"{invalid.Count} malformed ids: {string.Join("; ", invalid.Take(20))}.", latest.Resource.Url);
            throw new InvalidDataException($"{invalid.Count} geographic ids break the RO_<SIRUTA> contract; the geography is not published.");
        }

        var counties = entities.Count(e => e.Level == GeoLevels.Nuts3);
        var uats = entities.Count(e => e.Level == GeoLevels.Lau);
        if (counties != ExpectedCounties)
        {
            issues.Error(IssueCodes.SourceSchemaChanged, $"Expected {ExpectedCounties} counties in SIRUTA, found {counties}.");
        }

        issues.Info("geo.summary", $"{regions.Count} development regions, {counties} counties, {uats} UATs, {records.Count} SIRUTA records.");
        return new GeographyReference(SirutaRegister.CountryCode, $"SIRUTA {latest.Edition}", latest.Resource.Url, entities,
            SirutaRegister.LocalityParents(records), RomanianGeoAliases.Create(), [SirutaRegister.Source.Id],
            RomanianCodes.Schemes, RomanianCodes.Siruta);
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
