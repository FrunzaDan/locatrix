using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>
/// Romania's eight development regions, the NUTS 2 level (ADR-0035). Codes and names from the NUTS 2024 classification
/// (Commission Delegated Regulation (EU) 2023/674 amending the annexes of Regulation (EC) No 1059/2003; checked on
/// 2026-12-04 against GISCO's NUTS_AT_2024.csv, Eurostat's NUTS 2024–2027 change list, unchanged for Romania, and the geo
/// labels of Eurostat's API), set up by Law 315/2004 on regional development. A NUTS code nests in the code of its
/// parent (RO111 Bihor is in RO11 Nord-Vest), so a county's region is the first four characters of its NUTS code, which
/// SIRUTA gives; no other source.
/// </summary>
public static class DevelopmentRegions
{
    /// <summary>NUTS 2 code → official name (Romanian, as in the NUTS classification, with ș in comma-below form).</summary>
    public static IReadOnlyList<(string Code, string Name)> All { get; } =
    [
        ("RO11", "Nord-Vest"),
        ("RO12", "Centru"),
        ("RO21", "Nord-Est"),
        ("RO22", "Sud-Est"),
        ("RO31", "Sud-Muntenia"),
        ("RO32", "București-Ilfov"),
        ("RO41", "Sud-Vest Oltenia"),
        ("RO42", "Vest"),
    ];

    /// <summary>The NUTS 2 code a NUTS 3 code belongs to ("RO111" → "RO11").</summary>
    public static string RegionOf(string nuts3) => nuts3.Length == 5 ? nuts3[..4] : "";

    /// <summary>
    /// The counties (NUTS 3) with their region in <see cref="GeoEntity.MemberOf"/> (a county's parent stays the country);
    /// other entities unchanged. A county whose region is not among <paramref name="regions"/> stays without one.
    /// </summary>
    public static IReadOnlyList<GeoEntity> WithRegions(IReadOnlyList<GeoEntity> entities, IReadOnlyList<GeoEntity> regions)
    {
        ArgumentNullException.ThrowIfNull(entities);
        ArgumentNullException.ThrowIfNull(regions);
        var ids = regions.Select(r => r.Id).ToHashSet(StringComparer.Ordinal);
        return
        [
            .. entities.Select(e => e.Level == GeoLevels.Nuts3 && RegionOf(e.Codes.Code(GeoCodeSchemes.Nuts) ?? e.Id) is { } r && ids.Contains(r)
                ? e with { MemberOf = [r] }
                : e),
        ];
    }

    /// <summary>
    /// The region entities (level <see cref="GeoLevels.Nuts2"/>, parent the country), after checking that every county's
    /// NUTS code falls in one of them and that every region has counties. A county outside the list or an empty region
    /// means the classification changed: it is an error, and the regions are not published.
    /// </summary>
    public static IReadOnlyList<GeoEntity> Entities(IReadOnlyList<GeoEntity> counties, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(counties);
        ArgumentNullException.ThrowIfNull(issues);
        var codes = All.Select(r => r.Code).ToHashSet(StringComparer.Ordinal);
        var outside = counties.Where(c => !codes.Contains(RegionOf(c.Codes.Code(GeoCodeSchemes.Nuts) ?? c.Id))).Select(c => $"{c.Id} {c.Name}").ToList();
        var members = counties.GroupBy(c => RegionOf(c.Codes.Code(GeoCodeSchemes.Nuts) ?? c.Id), StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        var empty = All.Where(r => !members.ContainsKey(r.Code)).Select(r => r.Code).ToList();
        if (outside.Count > 0 || empty.Count > 0)
        {
            issues.Error(IssueCodes.SourceSchemaChanged,
                $"Counties and NUTS 2024 development regions disagree: counties in no region: {(outside.Count == 0 ? "none" : string.Join(", ", outside))}; "
                + $"regions without counties: {(empty.Count == 0 ? "none" : string.Join(", ", empty))}. The regions are not published.");
            return [];
        }

        issues.Info("geo.regions",
            $"{All.Count} development regions (NUTS 2024), counties per region: {string.Join(", ", All.Select(r => $"{r.Code} {members[r.Code]}"))}.");
        return
        [
            .. All.Select(r => new GeoEntity(r.Code, SirutaRegister.CountryCode, GeoLevels.Nuts2, r.Name, SirutaRegister.CountryCode,
                RomanianCodes.Of(nuts: r.Code))),
        ];
    }
}
