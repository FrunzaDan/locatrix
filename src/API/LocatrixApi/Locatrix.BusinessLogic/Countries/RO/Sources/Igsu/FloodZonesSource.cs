using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats.FileGdb;
using Locatrix.BusinessLogic.Sources.Ckan;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;

/// <summary>A water-depth class of IGSU's flood areas, as the intensity table names it.</summary>
/// <param name="Code">1 (low) to 3 (high): the order of the classes, deeper water is worse.</param>
public sealed record FloodDepth(byte Code, string Value, string SourceLabel, string Label);

/// <summary>The cached geodatabase and what the catalogue says about it.</summary>
public sealed record FloodZonesFile(string Path, string Sha256, string Url, DateTimeOffset RetrievedAt, string? SourceUpdatedAt);

/// <summary>What every pass over the file needs: the flood code (from the domain) and the depth of each hazard area.</summary>
public sealed class FloodZonesCatalog(short floodCode, IReadOnlyDictionary<short, string> hazardLabels, IReadOnlyDictionary<int, byte> depthByRid, int hazardRows, int riskZoneRows)
{
    public short FloodCode { get; } = floodCode;

    /// <summary>Hazard category code → INSPIRE label, from the <c>dNaturalHazardCategoryValue</c> domain.</summary>
    public IReadOnlyDictionary<short, string> HazardLabels { get; } = hazardLabels;

    /// <summary>Intensity row id (<c>RID</c>) → depth code 1–3, or 0 for rows that are not a flood depth class.</summary>
    public IReadOnlyDictionary<int, byte> DepthByRid { get; } = depthByRid;

    public int HazardRows { get; } = hazardRows;

    public int RiskZoneRows { get; } = riskZoneRows;
}

/// <summary>Counts and dates gathered while scanning the hazard areas, for the build report and the notes.</summary>
public sealed class FloodScanStats
{
    public Dictionary<short, int> RowsByCategory { get; } = [];

    public long[] AreasByDepth { get; } = new long[4];

    public long[] PointsByDepth { get; } = new long[4];

    public int WithoutDepth { get; set; }

    public int Empty { get; set; }

    public Dictionary<double, int> ReturnPeriods { get; } = [];

    public SortedSet<DateTime> ValidFrom { get; } = [];

    public SortedSet<DateTime> ValidTo { get; } = [];

    /// <summary>When the areas were loaded into the geodatabase (<c>beginLifespanVersion</c>, latest).</summary>
    public DateTime? LoadedOn { get; set; }
}

/// <summary>One flood area as stored: its depth class and its shape (decoded by the caller only when needed).</summary>
public readonly record struct FloodArea(int Fid, byte Depth, GdbShape Shape);

/// <summary>
/// IGSU's natural risk zones on data.gov.ro (<c>zone-de-risc-natural</c>, CC BY 4.0): one zipped Esri FileGDB read with
/// the managed reader of ADR-0017. Only the flood areas are used: <c>nzHazardAreaS</c> rows of the INSPIRE category
/// "flood", joined to <c>nzHazardAreaS_moi</c> (<c>IFCID</c> → <c>RID</c>) for the water-depth class.
/// </summary>
public static class FloodZonesSource
{
    public const string Package = "zone-de-risc-natural";
    public const string HazardTable = "nzHazardAreaS";
    public const string IntensityTable = "nzHazardAreaS_moi";
    public const string RiskZoneTable = "nzRiskZoneS";
    public const string CategoryField = "toh_hazardCategory";

    /// <summary>IGSU's depth classes (intensity unit "m"); the file states no depth thresholds for them.</summary>
    public static readonly IReadOnlyList<FloodDepth> Depths =
    [
        new(1, "low", "Scazut", "Low water depth"),
        new(2, "medium", "Mediu", "Medium water depth"),
        new(3, "high", "Ridicat", "High water depth"),
    ];

    private static readonly string[] ScanColumns =
        ["Shape", CategoryField, "IFCID", "loo_qtLikelihood_returnP", "validPeriod_from", "validPeriod_to", "beginLifespanVersion"];

    public static async Task<FloodZonesFile> LoadAsync(IRawStore raw, CancellationToken ct)
    {
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        if (!string.Equals(package.LicenseId, "CC-BY-4.0", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"The licence of {Package} is now '{package.LicenseId}', not CC-BY-4.0; check it before publishing.");
        }

        var resource = package.Resources.FirstOrDefault(r => r.Url.EndsWith(".gdb.zip", StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{Package} has no zipped FileGDB resource (*.gdb.zip).");
        var file = await raw.GetAsync("data-gov-ro", resource.Url, ct);
        return new FloodZonesFile(file.Path, file.Sha256, resource.Url, file.RetrievedAt, resource.LastModified ?? package.MetadataModified);
    }

    /// <summary>
    /// Checks the parts of the file the flood layer relies on and reads the depth of every hazard area. Fails when the
    /// category domain has no single "flood" code, when the shapes are not ETRS89/WGS 84 longitude/latitude (which the map
    /// takes as they are: they differ by well under a metre), or when the intensity table repeats a row id.
    /// </summary>
    public static FloodZonesCatalog ReadCatalog(FileGdbArchive gdb)
    {
        var items = gdb.ReadItems();
        var domain = items.DomainOf(HazardTable, CategoryField);
        var labels = domain.Values.ToDictionary(
            kv => short.Parse(kv.Key, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture), kv => kv.Value);
        var flood = labels.Where(kv => kv.Value == "flood").Select(kv => kv.Key).ToList();
        if (flood.Count != 1)
        {
            throw new InvalidDataException($"The domain {domain.Name} has {flood.Count} codes labelled 'flood'; exactly one was expected.");
        }

        var hazards = gdb.OpenTable(HazardTable);
        var shape = hazards.Fields[hazards.FieldIndex("Shape")].Geometry!;
        if (!shape.SpatialReferenceWkt.StartsWith("GEOGCS[\"GCS_ETRS_1989\"", StringComparison.Ordinal)
            && !shape.SpatialReferenceWkt.StartsWith("GEOGCS[\"GCS_WGS_1984\"", StringComparison.Ordinal))
        {
            throw new FileGdbNotSupportedException($"{HazardTable} is in an unexpected spatial reference: {shape.SpatialReferenceWkt[..Math.Min(80, shape.SpatialReferenceWkt.Length)]}");
        }

        var depths = new Dictionary<int, byte>();
        foreach (var row in gdb.OpenTable(IntensityTable).Rows("RID", "moi_quanlitativeValue", "moi_quantitativeValue_uom"))
        {
            if (row.LongInteger("RID") is not { } rid)
            {
                continue;
            }

            var label = row.Text("moi_quanlitativeValue");
            var depth = row.Text("moi_quantitativeValue_uom") == "m"
                ? Depths.FirstOrDefault(d => d.SourceLabel == label)?.Code ?? 0
                : (byte)0;
            if (!depths.TryAdd(rid, depth))
            {
                throw new InvalidDataException($"{IntensityTable} repeats RID {rid}.");
            }
        }

        var riskZones = gdb.HasTable(RiskZoneTable) ? gdb.OpenTable(RiskZoneTable).ValidRows : 0;
        return new FloodZonesCatalog(flood[0], labels, depths, hazards.ValidRows, riskZones);
    }

    /// <summary>
    /// The flood areas in file order. Rows of other hazards are counted in <paramref name="stats"/> and skipped; a flood
    /// row without a depth class is counted and skipped (reported by the caller). When <paramref name="wanted"/> is given,
    /// only areas whose bounding box it accepts are returned (the box is read without decoding the coordinates).
    /// </summary>
    public static IEnumerable<FloodArea> Scan(FileGdbArchive gdb, FloodZonesCatalog catalog, FloodScanStats? stats, Func<Envelope, bool>? wanted = null)
    {
        foreach (var row in gdb.OpenTable(HazardTable).Rows(ScanColumns))
        {
            var category = row.SmallInteger(CategoryField) ?? -1;
            if (stats is not null)
            {
                stats.RowsByCategory[category] = stats.RowsByCategory.GetValueOrDefault(category) + 1;
            }

            if (category != catalog.FloodCode)
            {
                continue;
            }

            var depth = row.LongInteger("IFCID") is { } id ? catalog.DepthByRid.GetValueOrDefault(id) : (byte)0;
            var shape = row.Shape("Shape");
            var (points, box) = shape?.ReadHeader() ?? (0, null);
            if (stats is not null)
            {
                if (depth == 0)
                {
                    stats.WithoutDepth++;
                }
                else if (box is null)
                {
                    stats.Empty++;
                }
                else
                {
                    stats.AreasByDepth[depth]++;
                    stats.PointsByDepth[depth] += points;
                }

                var returnPeriod = row.Double64("loo_qtLikelihood_returnP") ?? double.NaN;
                stats.ReturnPeriods[returnPeriod] = stats.ReturnPeriods.GetValueOrDefault(returnPeriod) + 1;
                if (row.Date("validPeriod_from") is { } from)
                {
                    stats.ValidFrom.Add(from);
                }

                if (row.Date("validPeriod_to") is { } to)
                {
                    stats.ValidTo.Add(to);
                }

                if (row.Date("beginLifespanVersion") is { } loaded && (stats.LoadedOn is null || loaded > stats.LoadedOn))
                {
                    stats.LoadedOn = loaded;
                }
            }

            if (depth == 0 || box is null || (wanted is not null && !wanted(box)))
            {
                continue;
            }

            yield return new FloodArea(row.Fid, depth, shape!);
        }
    }
}
