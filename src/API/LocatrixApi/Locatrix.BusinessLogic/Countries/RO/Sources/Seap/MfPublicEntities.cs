using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Seap;

/// <summary>
/// One row of MF's "Lista entităților publice" (columns read on the 01.11.2026 file): county, the entity's CUI (CIF), its
/// name, the UAT "pe raza căreia își desfășoară activitatea" (by name, no SIRUTA code) and the CUI of its principal
/// credit ordinator (1), empty for a principal ordinator itself (a town hall, a county council, a ministry).
/// </summary>
public sealed record PublicEntity(string Cui, string County, string Name, string UatName, string PrincipalCui);

/// <summary>What a public entity is to the place it is seated in (ADR-0046).</summary>
public enum PublicEntityRole
{
    /// <summary>The UAT itself: its town hall ("Comuna X", "Municipiul X", a Bucharest sector or the general mayoralty).</summary>
    TownHall,

    /// <summary>An institution the town hall funds (its principal ordinator is a town hall): schools, local services.</summary>
    Local,

    /// <summary>The county council ("Județul X").</summary>
    CountyCouncil,

    /// <summary>An institution the county council funds (county hospitals, social services).</summary>
    County,

    /// <summary>Anything else: ministries, agencies and their county offices; never spread over places.</summary>
    Other,
}

/// <summary>A public entity placed: its role, the UAT it is seated in (local roles) or the county (county roles).</summary>
public sealed record PlacedEntity(PublicEntity Entity, PublicEntityRole Role, GeoEntity? Uat, GeoEntity? County);

/// <summary>
/// MF's list of public entities on data.gov.ro (package <c>listaentitatipublice</c>, OGL-ROU-1.0, monthly snapshots):
/// the bridge CUI → (county, UAT name) for sources that name a public body only by its CUI (SEAP, ADR-0046).
/// </summary>
public static partial class MfPublicEntities
{
    public const string PackageName = "listaentitatipublice";

    private static readonly string[] TownHallWords = ["COMUNA", "COM", "ORASUL", "ORAS", "MUNICIPIUL", "MUN", "SECTORUL", "PRIMARIA", "UAT"];

    /// <summary>"lista_ep_portal_01112026.xls" → "2026-11-01"; null for another name.</summary>
    public static string? SnapshotDate(string url)
    {
        ArgumentNullException.ThrowIfNull(url);
        var m = SnapshotRegex().Match(url);
        return m.Success ? $"{m.Groups["y"].Value}-{m.Groups["m"].Value}-{m.Groups["d"].Value}" : null;
    }

    /// <summary>A CUI as written anywhere ("RO 8721959", "08721959 ", 4331031.0) → its digits without leading zeros; "" if none.</summary>
    public static string NormaliseCui(string? cui)
    {
        if (string.IsNullOrWhiteSpace(cui))
        {
            return "";
        }

        var text = cui.Trim();
        if (Numbers.TryParseFinite(text, out var number) && number >= 1 && number == Math.Floor(number))
        {
            return number.ToString("0", CultureInfo.InvariantCulture);
        }

        var digits = new string([.. text.Where(char.IsAsciiDigit)]);
        return digits.TrimStart('0');
    }

    /// <summary>The rows of the list's sheet, by header names (the header row must name the CUI and the UAT). Public for tests.</summary>
    public static IReadOnlyList<PublicEntity> Parse(IEnumerable<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var entities = new List<PublicEntity>();
        int[]? cols = null;
        foreach (var row in rows)
        {
            if (cols is null)
            {
                var keys = row.Select(NameNormalizer.Key).ToArray();
                int Find(string start) => Array.FindIndex(keys, k => k.StartsWith(start, StringComparison.Ordinal));
                var found = new[] { Find("JUDET"), Find("CIF ENTITATE PUBLICA"), Find("DENUMIRE ENTITATE PUBLICA"), Find("DENUMIRE UAT"), Find("CIF ORDONATOR PRINCIPAL DE CREDITE 1") };
                if (found.All(i => i >= 0))
                {
                    cols = found;
                }

                continue;
            }

            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            var cui = NormaliseCui(Cell(cols[1]));
            if (cui.Length == 0)
            {
                continue;
            }

            entities.Add(new PublicEntity(cui, Cell(cols[0]), Cell(cols[2]), Cell(cols[3]), NormaliseCui(Cell(cols[4]))));
        }

        return cols is null
            ? throw new InvalidDataException("The MF list of public entities has no header naming 'CIF Entitate Publica' and 'Denumire UAT'; its layout changed.")
            : entities;
    }

    /// <summary>
    /// The latest monthly file of the list (by the date in its name), read and placed. Checks the package's licence
    /// (OGL-ROU-1.0) on every build.
    /// </summary>
    public static async Task<PublicEntityDirectory> LoadAsync(BuildContext context, UatLocalities? localities, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var latest = package.Resources
            .Select(r => (Resource: r, Date: SnapshotDate(r.Url)))
            .Where(r => r.Date is not null)
            .OrderByDescending(r => r.Date, StringComparer.Ordinal)
            .FirstOrDefault();
        if (latest.Date is null)
        {
            throw new InvalidDataException($"{PackageName} has no file named lista_ep_portal_<ddmmyyyy>.");
        }

        var file = await context.Raw.GetAsync(SourceRegistry.MfPublicEntities.Id, latest.Resource.Url, ct);
        var rows = XlsReader.ReadSheets(file.ReadAllBytes()).SelectMany(s => s.Rows);
        var entities = Parse(rows);
        context.Issues.Info("source.edition", $"MF list of public entities of {latest.Date}: {entities.Count:N0} entities.", latest.Resource.Url);
        return PublicEntityDirectory.Build(entities, context.Geography, localities, context.Issues, latest.Date, latest.Resource.Url, file);
    }

    /// <summary>True when the entity's own name is a town hall's ("COMUNA CIUGUD", "PRIMARIA COMUNEI LUDESTI", "SECTORUL 1 …").</summary>
    public static bool HasTownHallName(string name)
    {
        var first = NameNormalizer.Key(name).Split(' ', 2)[0];
        return TownHallWords.Contains(first, StringComparer.Ordinal);
    }

    [GeneratedRegex(@"lista_ep_portal_(?<d>\d{2})(?<m>\d{2})(?<y>\d{4})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex SnapshotRegex();
}

/// <summary>
/// The MF list placed (ADR-0046): every entity's county by name, its UAT through <see cref="UatNameMatcher"/> (each
/// distinct county and UAT name once, counted in <see cref="Tally"/>), and its role from its own name and its principal
/// ordinator: a town hall is a principal ordinator named like its UAT; a county council is a principal ordinator named
/// "Județul X" (placed in county X, whatever county row lists it); an institution follows the town hall or county council
/// that funds it; everything else is <see cref="PublicEntityRole.Other"/>.
/// </summary>
public sealed class PublicEntityDirectory
{
    private readonly Dictionary<string, PlacedEntity> _byCui;

    private PublicEntityDirectory(Dictionary<string, PlacedEntity> byCui, UatMatchTally tally, string snapshot, string url, RawFile? file)
    {
        _byCui = byCui;
        Tally = tally;
        Snapshot = snapshot;
        Url = url;
        File = file;
    }

    /// <summary>How the list's distinct (county, UAT name) pairs matched.</summary>
    public UatMatchTally Tally { get; }

    /// <summary>The date of the monthly file ("2026-11-01").</summary>
    public string Snapshot { get; }

    public string Url { get; }

    public RawFile? File { get; }

    public int Count => _byCui.Count;

    public PlacedEntity? Find(string cui) => _byCui.GetValueOrDefault(MfPublicEntities.NormaliseCui(cui));

    public IEnumerable<PlacedEntity> Entities => _byCui.Values;

    /// <summary>Places every entity of the list. Unmatched counties and UAT names are reported once each. Public for tests.</summary>
    public static PublicEntityDirectory Build(
        IReadOnlyList<PublicEntity> entities, GeographyReference geography, UatLocalities? localities, IssueLog issues,
        string snapshot = "", string url = "", RawFile? file = null)
    {
        ArgumentNullException.ThrowIfNull(entities);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var tally = new UatMatchTally();
        var counties = new Dictionary<string, GeoEntity?>(StringComparer.Ordinal);
        var uats = new Dictionary<(string County, string Name), GeoEntity?>();
        GeoEntity? County(string name)
        {
            var key = NameNormalizer.Key(name);
            if (!counties.TryGetValue(key, out var county))
            {
                var match = geography.Matcher.MatchName(GeoLevels.Nuts3, name);
                counties[key] = county = match.Entity;
                if (county is null)
                {
                    issues.Warning(IssueCodes.GeoUnmatched, $"MF list: the county '{name}' matches no county; its entities are not placed.", snapshot);
                }
            }

            return county;
        }

        GeoEntity? Uat(GeoEntity county, string name)
        {
            var key = (county.Id, NameNormalizer.Key(name));
            if (!uats.TryGetValue(key, out var uat))
            {
                uats[key] = uat = UatNameMatcher.Match(geography, county, name, issues, localities, tally).Uat;
            }

            return uat;
        }

        // Pass 1: principal ordinators that are town halls or county councils.
        var townHalls = new Dictionary<string, PlacedEntity>(StringComparer.Ordinal);
        var councils = new Dictionary<string, PlacedEntity>(StringComparer.Ordinal);
        foreach (var e in entities.Where(e => e.PrincipalCui.Length == 0))
        {
            if (UatNameMatcher.IsCountyCouncil(e.Name) && NameNormalizer.Key(e.Name).StartsWith("JUDETUL ", StringComparison.Ordinal))
            {
                var own = geography.Matcher.MatchName(GeoLevels.Nuts3, e.Name).Entity;
                if (own is not null)
                {
                    councils[e.Cui] = new PlacedEntity(e, PublicEntityRole.CountyCouncil, null, own);
                }

                continue;
            }

            if (!MfPublicEntities.HasTownHallName(e.Name) || County(e.County) is not { } county || Uat(county, e.UatName) is not { } seat)
            {
                continue;
            }

            // The entity names its own UAT ("COMUNA TIRNOVA" seated in "Comuna Tarnova"): both must reach the same UAT.
            var named = UatNameMatcher.Resolve(geography, county, e.Name, localities);
            if (named.Uat?.Id == seat.Id)
            {
                townHalls[e.Cui] = new PlacedEntity(e, PublicEntityRole.TownHall, seat, county);
            }
        }

        var byCui = new Dictionary<string, PlacedEntity>(StringComparer.Ordinal);
        foreach (var e in entities)
        {
            if (townHalls.TryGetValue(e.Cui, out var hall))
            {
                byCui[e.Cui] = hall;
            }
            else if (councils.TryGetValue(e.Cui, out var council))
            {
                byCui[e.Cui] = council;
            }
            else if (townHalls.TryGetValue(e.PrincipalCui, out var funder))
            {
                // Seated where the list says; a seat that matches no UAT falls back to the funding town hall's UAT.
                var county = County(e.County);
                var seat = county is null ? null : Uat(county, e.UatName);
                byCui[e.Cui] = new PlacedEntity(e, PublicEntityRole.Local, seat ?? funder.Uat, seat is null ? funder.County : county);
            }
            else if (councils.TryGetValue(e.PrincipalCui, out var countyFunder))
            {
                byCui[e.Cui] = new PlacedEntity(e, PublicEntityRole.County, null, countyFunder.County);
            }
            else
            {
                byCui[e.Cui] = new PlacedEntity(e, PublicEntityRole.Other, null, County(e.County));
            }
        }

        var roles = byCui.Values.GroupBy(p => p.Role).OrderBy(g => g.Key).Select(g => $"{g.Count():N0} {g.Key}");
        issues.Info("source.public_entities",
            $"MF list of public entities {snapshot}: {string.Join(", ", roles)} (town halls are principal ordinators named like their UAT; institutions follow the town hall or county council that funds them).",
            url);
        tally.Report(issues, $"MF list {snapshot}, distinct county and UAT names", withMoney: false, url);
        return new PublicEntityDirectory(byCui, tally, snapshot, url, file);
    }
}
