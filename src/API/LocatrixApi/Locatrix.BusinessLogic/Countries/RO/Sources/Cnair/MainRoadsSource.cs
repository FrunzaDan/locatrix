using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cnair;

/// <summary>One main-road section as published for the strategic noise maps (INSPIRE / END "MajorRoadSource").</summary>
/// <param name="Id">The END road id (<c>roadId_identifier</c>, e.g. RD_RO_00_49).</param>
/// <param name="Code">The road number (<c>roadNationalCode</c>, e.g. DN2, A1, DJ592).</param>
/// <param name="Name">The section as the source names it (e.g. "DN2 / km 147.87 - km 152.43").</param>
/// <param name="EuroRoute">The E-road (<c>EURoadId</c>), when the section is on one.</param>
/// <param name="VehiclesPerYear">The source's annual traffic flow (vehicles per year); null when missing or not positive.</param>
/// <param name="LengthMetres">The source's section length in metres; null when missing or not positive.</param>
/// <param name="MappedMetres">The length of the line as drawn, in EPSG:3035 metres (for the length check only).</param>
/// <param name="Geometry">The centre line in WGS 84 longitude/latitude.</param>
public sealed record MainRoadSection(
    string Id, string Code, string Name, string? EuroRoute, long? VehiclesPerYear, long? LengthMetres, double MappedMetres, LineString Geometry);

public sealed record MainRoads(
    IReadOnlyList<MainRoadSection> Sections, string SourceUrl, DateTimeOffset RetrievedAt, string? SourceUpdatedAt, string? Version);

/// <summary>
/// Loads the main roads outside agglomerations of the strategic noise maps (Directive 2002/49/EC, art. 7) from
/// data.gov.ro: one GeoPackage (<c>MajorRoadSource299_outsideagg.gpkg</c>) published by the environment ministry (MMAP),
/// CC BY 4.0, with the roads of CNAIR S.A., Timiș and Bihor county councils and Voluntari city hall. The lines are in
/// ETRS89 / LAEA Europe (EPSG:3035) and are converted to longitude/latitude with <see cref="Laea3035.Inverse"/>.
/// </summary>
public static partial class MainRoadsSource
{
    public const string Package = "drumurile-principale-din-romania-din-afara-aglomerarilor-art-7-din-directiva-2002-49-ce";

    public const string SourceId = "cnair-main-roads";

    /// <summary>The source's spatial reference system: ETRS89-extended / LAEA Europe.</summary>
    public const int Laea = 3035;

    /// <summary>A section whose drawn line differs from its stated length by more than this share is reported.</summary>
    public const double LengthTolerance = 0.25;

    public static readonly IReadOnlyList<string> Columns =
    [
        "roadId_identifier", "roadNationalCode", "roadName_localName", "EURoadId", "annualTrafficFlow", "length",
        "inspireId_versionId",
    ];

    private static readonly GeometryFactory Wgs84 = new(new PrecisionModel(), 4326);

    public static async Task<MainRoads> LoadAsync(IRawStore raw, IssueLog issues, Action<int> rowsRead, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(rowsRead);
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        if (!string.Equals(package.LicenseId, SourceRegistry.CkanCcBy40, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"The licence of {Package} is now '{package.LicenseId}', not CC-BY-4.0; check it before publishing.");
        }

        var resource = package.Resources.FirstOrDefault(r => string.Equals(r.Format, "gpkg", StringComparison.OrdinalIgnoreCase)
                                                             || r.Url.EndsWith(".gpkg", StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{Package} has no GeoPackage resource.");
        var file = await raw.GetAsync("data-gov-ro", resource.Url, ct);
        var (sections, rows, lastChange, version) = Read(file.Path, issues, resource.Url);
        rowsRead(rows);
        return new MainRoads(sections, resource.Url, file.RetrievedAt, lastChange ?? resource.LastModified ?? package.MetadataModified, version);
    }

    /// <summary>
    /// Reads the sections of the GeoPackage at <paramref name="path"/>. Rows without an id, a road number or a line are
    /// left out and reported; a missing or non-positive traffic or length is published as not stated and reported.
    /// </summary>
    public static (IReadOnlyList<MainRoadSection> Sections, int Rows, string? LastChange, string? Version) Read(string path, IssueLog issues, string url)
    {
        ArgumentNullException.ThrowIfNull(issues);
        var table = GeoPackageReader.ReadFeatures(path, Columns);
        if (table.SrsId != Laea)
        {
            throw new InvalidDataException($"Main roads are in SRS {table.SrsId}; only EPSG:{Laea} is supported.");
        }

        var sections = new List<MainRoadSection>(table.Rows.Count);
        var dropped = new List<string>();
        var noTraffic = new List<string>();
        var noLength = new List<string>();
        var lengthOff = new List<string>();
        var lengthWrong = new List<string>();
        var versions = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var row in table.Rows)
        {
            var id = Text(row.Attributes["roadId_identifier"]);
            var code = Text(row.Attributes["roadNationalCode"]);
            if (id is null || code is null || row.Geometry is not LineString { IsEmpty: false, NumPoints: >= 2 } line)
            {
                dropped.Add(id ?? code ?? "(no id)");
                continue;
            }

            if (Text(row.Attributes["inspireId_versionId"]) is { } v)
            {
                versions.Add(v);
            }

            var traffic = Positive(row.Attributes["annualTrafficFlow"]);
            if (traffic is null)
            {
                noTraffic.Add(id);
            }

            var name = Text(row.Attributes["roadName_localName"]) ?? code;
            var length = Positive(row.Attributes["length"]);
            if (length is null)
            {
                noLength.Add(id);
            }
            else if (Far(line.Length, length.Value))
            {
                var stated = length.Value.ToString(CultureInfo.InvariantCulture);
                var drawn = Math.Round(line.Length).ToString(CultureInfo.InvariantCulture);
                if (KmRangeMetres(name) is { } range && Far(range, length.Value))
                {
                    // The section's own kilometre range and its line both disagree with the stated length.
                    lengthWrong.Add($"{id} ({name}: {stated} m stated, {drawn} m drawn)");
                    length = null;
                }
                else
                {
                    lengthOff.Add($"{id} ({code}: {stated} m stated, {drawn} m drawn)");
                }
            }

            sections.Add(new MainRoadSection(id, code, name, Text(row.Attributes["EURoadId"]), traffic, length, line.Length, ToWgs84(line)));
        }

        var duplicates = sections.GroupBy(s => s.Id, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            throw new InvalidDataException($"Main-road section ids are not unique: {Sample(duplicates)}");
        }

        if (dropped.Count > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"{dropped.Count} main-road rows have no id, road number or line and are not published: {Sample(dropped)}", url);
        }

        if (noTraffic.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{noTraffic.Count} main-road sections have no positive annual traffic flow; shown as not stated: {Sample(noTraffic)}", url);
        }

        if (noLength.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{noLength.Count} main-road sections have no positive length; shown as not stated: {Sample(noLength)}", url);
        }

        if (lengthWrong.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{lengthWrong.Count} main-road sections have a stated length that their kilometre range and their line both contradict by more than {LengthTolerance:P0}; the length is left out: {Sample(lengthWrong)}", url);
        }

        if (lengthOff.Count > 0)
        {
            issues.Warning(IssueCodes.ValueOutOfRange, $"{lengthOff.Count} main-road sections are drawn more than {LengthTolerance:P0} longer or shorter than their stated length, which their kilometre range confirms (both published as the source has them): {Sample(lengthOff)}", url);
        }

        return (sections, table.Rows.Count, table.LastChange, versions.Count == 0 ? null : string.Join(", ", versions));
    }

    /// <summary>
    /// The road category read from the road number's prefix (Romanian road numbering): A motorway, DN national road, DJ
    /// county road; any other code (bypasses VO_, ring roads CB, CORA, C65F) is "other".
    /// </summary>
    public static string Category(string code)
    {
        ArgumentNullException.ThrowIfNull(code);
        if (code.Length > 1 && code[0] == 'A' && char.IsAsciiDigit(code[1]))
        {
            return "motorway";
        }

        return code.StartsWith("DN", StringComparison.Ordinal) && code.Length > 2 && char.IsAsciiDigit(code[2]) ? "national"
            : code.StartsWith("DJ", StringComparison.Ordinal) && code.Length > 2 && char.IsAsciiDigit(code[2]) ? "county"
            : "other";
    }

    /// <summary>
    /// The length of a section named "DN2 / km 147.87 - km 152.43" from its kilometre range, in metres; null when the name
    /// holds no range.
    /// </summary>
    public static double? KmRangeMetres(string name)
    {
        var match = KmRange().Match(name);
        return match.Success && Numbers.TryParseFinite(match.Groups["from"].Value, out var from) && Numbers.TryParseFinite(match.Groups["to"].Value, out var to)
            ? Math.Abs(to - from) * 1000
            : null;
    }

    /// <summary>A copy of an EPSG:3035 line in WGS 84 longitude/latitude (ETRS89, within a metre of WGS 84).</summary>
    public static LineString ToWgs84(LineString line)
    {
        ArgumentNullException.ThrowIfNull(line);
        var coordinates = new Coordinate[line.NumPoints];
        for (var i = 0; i < coordinates.Length; i++)
        {
            var c = line.GetCoordinateN(i);
            var (lon, lat) = Laea3035.Inverse(c.X, c.Y);
            coordinates[i] = new Coordinate(lon, lat);
        }

        return Wgs84.CreateLineString(coordinates);
    }

    private static bool Far(double value, double stated) => Math.Abs(value - stated) > LengthTolerance * stated;

    [GeneratedRegex(@"km\s*(?<from>\d+(?:\.\d+)?)\s*-\s*km\s*(?<to>\d+(?:\.\d+)?)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex KmRange();

    private static string? Text(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static long? Positive(string? value) =>
        Numbers.TryParseFinite(value, out var number) && number > 0 ? (long)Math.Round(number) : null;

    private static string Sample(List<string> items) =>
        string.Join(", ", items.Take(20)) + (items.Count > 20 ? ", …" : "");
}
