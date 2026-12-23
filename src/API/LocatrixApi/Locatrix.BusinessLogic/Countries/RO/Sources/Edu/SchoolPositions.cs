using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <param name="Year">The year the position describes: Eurostat's file or the ministry's of 2017.</param>
public sealed record SchoolPosition(double Longitude, double Latitude, int Year);

/// <summary>Why a unit has no position on the map.</summary>
public enum SchoolOffMap
{
    /// <summary>Neither source gives one.</summary>
    None,

    /// <summary>Those given lie outside the unit's own municipality (UAT).</summary>
    Outside,

    /// <summary>Those given are shared by units of different villages, or of three or more streets: a guess at the place, not the school.</summary>
    Shared,
}

/// <param name="MedianDisagreementKm">Half of the units with a usable position in both sources have them farther apart than this.</param>
public sealed record SchoolPlacing(
    IReadOnlyDictionary<string, SchoolPosition> Positions, IReadOnlyDictionary<string, SchoolOffMap> OffMap, double? MedianDisagreementKm);

/// <summary>
/// The position of each unit of the school network (ADR-0107). Both sources geocoded the postal addresses, and both put
/// some schools in the wrong place, so a position counts only inside the unit's own UAT and when it is not a point where
/// units of several villages or streets were put for want of a better one. Eurostat's first, the ministry's of 2017 next.
/// </summary>
public static class SchoolPositions
{
    public const string Package = "coordonate-geografice-unitati-de-invatamant-geocodare";

    /// <summary>The year of the ministry's file.</summary>
    public const int MinistryYear = 2017;

    /// <summary>Units of this many streets on one point were placed by their town, not by their address.</summary>
    public const int StreetsOfAGuess = 3;

    /// <summary>A SIIIR code has ten digits; some files drop its leading zero.</summary>
    public static string Code(string code) => code.Trim().PadLeft(10, '0');

    /// <summary>The ministry's positions by SIIIR code, with the file they came from.</summary>
    public static async Task<(IReadOnlyDictionary<string, SchoolPosition> Positions, RawFile File)> LoadMinistryAsync(IRawStore raw, CancellationToken ct)
    {
        var package = await new CkanClient(raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(Package, ct);
        if (!string.Equals(package.LicenseId, SourceRegistry.CkanOglRou10, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"{Package} is under '{package.LicenseId ?? "no licence"}', not OGL-ROU-1.0; not read.");
        }

        var resource = package.Resources.FirstOrDefault(r => string.Equals(r.Format, "XLSX", StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{Package} has no XLSX resource.");
        var file = await raw.GetAsync(SourceRegistry.SchoolPositions.Id, resource.Url, ct);
        return (ReadMinistry(XlsxReader.ReadFirstSheet(file.ReadAllBytes())), file);
    }

    /// <summary>The workbook's rows (Cod_SIIIR, LAT, LONG); rows without a position are left out (the file has such rows by design).</summary>
    public static IReadOnlyDictionary<string, SchoolPosition> ReadMinistry(IReadOnlyList<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var header = rows.Count > 0 ? rows[0].Select(c => c.Trim()).ToArray() : [];
        var (iCode, iLat, iLon) = (Array.IndexOf(header, "Cod_SIIIR"), Array.IndexOf(header, "LAT"), Array.IndexOf(header, "LONG"));
        if (iCode < 0 || iLat < 0 || iLon < 0)
        {
            throw new InvalidDataException("The ministry's school coordinates lack Cod_SIIIR, LAT or LONG.");
        }

        var positions = new Dictionary<string, SchoolPosition>(StringComparer.Ordinal);
        foreach (var row in rows.Skip(1))
        {
            if (row.Length > Math.Max(iCode, Math.Max(iLat, iLon)) && row[iCode].Trim().Length > 0
                && Numbers.TryParseFinite(row[iLat], out var lat)
                && Numbers.TryParseFinite(row[iLon], out var lon)
                && lat is > 0 and < 90 && lon is > 0 and < 180)
            {
                positions.TryAdd(Code(row[iCode]), new SchoolPosition(lon, lat, MinistryYear));
            }
        }

        return positions;
    }

    /// <summary>Chooses each unit's position. <paramref name="uatAt"/> gives the id of the UAT a point lies in, <paramref name="uatOf"/> the unit's own.</summary>
    public static SchoolPlacing Choose(
        IReadOnlyList<SchoolUnit> units,
        IReadOnlyDictionary<string, SchoolPosition> eurostat,
        IReadOnlyDictionary<string, SchoolPosition> ministry,
        Func<SchoolPosition, string?> uatAt,
        Func<SchoolUnit, string?> uatOf)
    {
        ArgumentNullException.ThrowIfNull(units);
        ArgumentNullException.ThrowIfNull(uatAt);
        ArgumentNullException.ThrowIfNull(uatOf);
        // The ministry spread the units of one address by small steps of longitude: its points are compared loosely.
        var first = Check(units, eurostat, p => (Math.Round(p.Latitude, 5), Math.Round(p.Longitude, 5)), uatAt, uatOf);
        var second = Check(units, ministry, p => (Math.Round(p.Latitude, 5), Math.Round(p.Longitude, 2)), uatAt, uatOf);
        var positions = new Dictionary<string, SchoolPosition>(StringComparer.Ordinal);
        var off = new Dictionary<string, SchoolOffMap>(StringComparer.Ordinal);
        var apart = new List<double>();
        foreach (var code in units.Select(u => Code(u.UnitId)))
        {
            var (a, b) = (first.GetValueOrDefault(code), second.GetValueOrDefault(code));
            if ((a.Position ?? b.Position) is { } chosen)
            {
                positions[code] = chosen;
            }
            else
            {
                off[code] = a.Why == SchoolOffMap.None ? b.Why : a.Why;
            }

            if (a.Position is { } x && b.Position is { } y)
            {
                apart.Add(Km(x, y));
            }
        }

        apart.Sort();
        return new SchoolPlacing(positions, off, apart.Count > 0 ? apart[apart.Count / 2] : null);
    }

    /// <summary>One source's positions: usable, or why not. Units the source does not place are absent.</summary>
    private static Dictionary<string, (SchoolPosition? Position, SchoolOffMap Why)> Check(
        IReadOnlyList<SchoolUnit> units,
        IReadOnlyDictionary<string, SchoolPosition> source,
        Func<SchoolPosition, (double, double)> pointOf,
        Func<SchoolPosition, string?> uatAt,
        Func<SchoolUnit, string?> uatOf)
    {
        var placed = units
            .Select(u => (Unit: u, Code: Code(u.UnitId), Position: source.GetValueOrDefault(Code(u.UnitId))))
            .Where(p => p.Position is not null)
            .ToList();
        var result = new Dictionary<string, (SchoolPosition?, SchoolOffMap)>(StringComparer.Ordinal);
        foreach (var point in placed.GroupBy(p => pointOf(p.Position!)))
        {
            var guess = point.Select(p => p.Unit.Siruta).Distinct(StringComparer.Ordinal).Count() > 1
                || point.Select(p => Street(p.Unit.Street)).Where(s => s.Length > 0).Distinct(StringComparer.Ordinal).Count() >= StreetsOfAGuess;
            foreach (var (unit, code, position) in point)
            {
                result[code] = uatOf(unit) is not { } own || uatAt(position!) != own ? (null, SchoolOffMap.Outside)
                    : guess ? (null, SchoolOffMap.Shared)
                    : (position, SchoolOffMap.None);
            }
        }

        return result;
    }

    /// <summary>A street's name without the word for its kind, for telling two streets apart.</summary>
    private static string Street(string? street)
    {
        var words = NameNormalizer.Key(street ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return string.Join(' ', words.SkipWhile(w => w is "STR" or "STRADA" or "BD" or "BDUL" or "B" or "BLVD" or "BULEVARDUL" or "ALEEA" or "CALEA" or "NR"));
    }

    /// <summary>The distance between two positions, on a plane at their latitude: enough for a few kilometres.</summary>
    private static double Km(SchoolPosition a, SchoolPosition b)
    {
        const double KmPerDegree = 111.32;
        var x = (a.Longitude - b.Longitude) * KmPerDegree * Math.Cos(a.Latitude * Math.PI / 180);
        var y = (a.Latitude - b.Latitude) * KmPerDegree;
        return Math.Sqrt((x * x) + (y * y));
    }
}
