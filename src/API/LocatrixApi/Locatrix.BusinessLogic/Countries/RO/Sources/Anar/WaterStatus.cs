using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Formats.Shapefile;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>One water body of the report. The statuses are null where the report gives none ("Not applicable", "U").</summary>
/// <param name="Ecological">One of <see cref="WaterStatus.EcologicalClasses"/>; always null for groundwater.</param>
/// <param name="Chemical"><see cref="WaterStatus.GoodChemical"/> or <see cref="WaterStatus.PoorChemical"/>.</param>
/// <param name="Kind">Natural, heavily modified or artificial (surface water).</param>
/// <param name="Water">River, lake, reservoir, coastal or transitional water, open sea (surface water).</param>
public sealed record WaterBodyStatus(string Code, string? Ecological, string? EcologicalConfidence, string? Chemical, string? Kind, string? Water);

/// <summary>The status of every water body, with where it was read.</summary>
public sealed record WaterStatusTable(IReadOnlyDictionary<string, WaterBodyStatus> Bodies, string SourceUrl, DateTimeOffset RetrievedAt, string? SourceUpdatedAt);

/// <summary>
/// Romania's third report under the Water Framework Directive (2000/60/EC), as ANAR publishes it on data.gov.ro (CC BY 4.0):
/// the status of each surface and groundwater body, joined to its shape by the EU code. The codes' meaning is the EU's
/// (WFD Reporting Guidance, CIS Guidance Document No. 35, pages 49, 50, 62 and 86).
/// </summary>
public static class WaterStatus
{
    public const string ReportPackage = "directiva-cadru-apa-2000-60-ce";
    public const string ZonesPackage = "zone-de-administrare-restrictie-reglementare-si-unitati-de-raportare";
    public const string GeologyPackage = "geologie";

    /// <summary>The years the statuses were assessed in: from 2015 to 2020, 2018-2020 for most water bodies.</summary>
    public const string Period = "2020";

    public const string High = "high-status";
    public const string Good = "good-status";
    public const string Moderate = "moderate-status";
    public const string Poor = "poor-status";
    public const string Bad = "bad-status";

    public const string GoodChemical = "good-chemical";
    public const string PoorChemical = "poor-chemical";

    /// <summary>The five classes, best first, on the EU's own order (ADR-0140).</summary>
    public static readonly IReadOnlyList<OverlayCategory> EcologicalClasses =
    [
        new(High, "High status", Rating: 2),
        new(Good, "Good status", Rating: 1),
        new(Moderate, "Moderate status", Rating: 0),
        new(Poor, "Poor status", Rating: -1),
        new(Bad, "Bad status", Rating: -2),
    ];

    public static readonly IReadOnlyList<OverlayCategory> ChemicalClasses =
    [
        new(GoodChemical, "Good status", Rating: 1),
        new(PoorChemical, "Poor status", Rating: -1),
    ];

    public static Task<WaterStatusTable> SurfaceAsync(IRawStore raw, IssueLog issues, CancellationToken ct) =>
        LoadAsync(raw, "dca_art_5.zip", "SurfaceWaterBody.csv", rows => Surface(rows, issues), ct);

    public static Task<WaterStatusTable> GroundwaterAsync(IRawStore raw, IssueLog issues, CancellationToken ct) =>
        LoadAsync(raw, "art-3_6.zip", "GroundWaterBody.csv", rows => Groundwater(rows, issues), ct);

    private static async Task<WaterStatusTable> LoadAsync(
        IRawStore raw, string fileName, string csvName, Func<IReadOnlyList<string[]>, Dictionary<string, WaterBodyStatus>> read, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var package = await new CkanClient(raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(ReportPackage, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resource = package.Resources.FirstOrDefault(r => r.Url.EndsWith("/" + fileName, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{ReportPackage} has no resource {fileName}.");
        var file = await raw.GetAsync("data-gov-ro", resource.Url, ct);
        await using var stream = file.OpenRead();
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read);
        var entry = archive.Entries.SingleOrDefault(e => e.Name == csvName) ?? throw new InvalidDataException($"{fileName} has no {csvName}.");
        using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
        return new WaterStatusTable(
            read(CsvReader.Parse(await reader.ReadToEndAsync(ct), ',')), resource.Url, file.RetrievedAt, resource.LastModified ?? package.MetadataModified);
    }

    /// <summary>The rows of SurfaceWaterBody.csv by EU code. Public for tests.</summary>
    public static Dictionary<string, WaterBodyStatus> Surface(IReadOnlyList<string[]> rows, IssueLog issues) =>
        Read(rows, issues, "euSurfaceWaterBodyCode", "swChemicalStatusValue", (cell, code) => new WaterBodyStatus(
            code,
            Known(cell("swEcologicalStatusOrPotentialValue"), Ecological, code, "ecological status", issues),
            Confidence(cell("swEcologicalAssessmentConfidence")),
            Known(cell("swChemicalStatusValue"), Chemical, code, "chemical status", issues),
            cell("naturalAWBHMWB") switch
            {
                "Natural" => "natural",
                "Heavily Modified" => "heavily modified",
                "Artificial" => "artificial",
                _ => null,
            },
            Water(cell("surfaceWaterBodyCategory"), cell("reservoir"))));

    /// <summary>The rows of GroundWaterBody.csv by EU code. Public for tests.</summary>
    public static Dictionary<string, WaterBodyStatus> Groundwater(IReadOnlyList<string[]> rows, IssueLog issues) =>
        Read(rows, issues, "euGroundWaterBodyCode", "gwChemicalStatusValue", (cell, code) => new WaterBodyStatus(
            code, null, null, Known(cell("gwChemicalStatusValue"), Chemical, code, "chemical status", issues), null, null));

    private static Dictionary<string, WaterBodyStatus> Read(
        IReadOnlyList<string[]> rows, IssueLog issues, string codeColumn, string required, Func<Func<string, string>, string, WaterBodyStatus> body)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(issues);
        var header = rows.Count > 1 ? rows[0].Select(h => h.Trim().TrimStart('\uFEFF')).ToList() : throw new InvalidDataException($"{ReportPackage}: the file has no rows.");
        int Column(string name) => header.IndexOf(name) is var i and >= 0 ? i : throw new InvalidDataException($"{ReportPackage}: no column '{name}'.");
        Column(required);
        var bodies = new Dictionary<string, WaterBodyStatus>(StringComparer.Ordinal);
        foreach (var row in rows.Skip(1).Where(r => r.Any(c => !string.IsNullOrWhiteSpace(c))))
        {
            string Cell(string name) => Column(name) is var i && i < row.Length ? (row[i] ?? "").Trim() : "";
            var code = Cell(codeColumn);
            if (code.Length == 0 || !bodies.TryAdd(code, body(Cell, code)))
            {
                throw new InvalidDataException($"{ReportPackage}: the water body code '{code}' is empty or in the file twice.");
            }
        }

        return bodies;
    }

    private static string? Ecological(string value) => value switch
    {
        "1" => High,
        "2" => Good,
        "3" => Moderate,
        "4" => Poor,
        "5" => Bad,
        _ => null,
    };

    private static string? Chemical(string value) => value switch
    {
        "2" => GoodChemical,
        "3" => PoorChemical,
        _ => null,
    };

    /// <summary>The report's category in words; its column <c>reservoir</c> says which lakes are reservoirs.</summary>
    public static string? Water(string category, string reservoir) => category switch
    {
        "RW" => "river",
        "LW" when reservoir?.StartsWith("Reservoir", StringComparison.Ordinal) == true => "reservoir",
        "LW" => "lake",
        "CW" => "coastal water",
        "TW" => "transitional water",
        "TeW" => "open sea",
        _ => null,
    };

    /// <summary>"0" (no information) and anything else is no confidence at all.</summary>
    private static string? Confidence(string value) => value switch
    {
        "1" => "low",
        "2" => "medium",
        "3" => "high",
        _ => null,
    };

    private static string? Known(string value, Func<string, string?> read, string code, string what, IssueLog issues)
    {
        var known = read(value);
        if (known is null)
        {
            issues.Info("value.not_stated", $"Water body {code} has the {what} '{value}': shown as not stated.", ReportPackage);
        }

        return known;
    }

    /// <summary>
    /// The current shapes of a layer with their status. A shape whose <c>endlife</c> has passed was split, renamed or dropped
    /// and is left out; a current shape without a status, or a status without a shape, is reported.
    /// </summary>
    public static List<(ShapeRecord Shape, WaterBodyStatus Status)> Join(AnarLayer layer, WaterStatusTable table, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(layer);
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(issues);
        var current = layer.Records.Where(r => AnarHydrography.Text(r.Attributes, "endlife") is null or "9999-12-31").ToList();
        var joined = new List<(ShapeRecord, WaterBodyStatus)>(current.Count);
        var without = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var shape in current)
        {
            var code = AnarHydrography.Text(shape.Attributes, "thematicid") ?? $"record-{shape.Number}";
            if (!seen.Add(code))
            {
                throw new InvalidDataException($"{layer.Name}: the water body {code} has two current shapes.");
            }

            if (table.Bodies.TryGetValue(code, out var status))
            {
                joined.Add((shape, status));
            }
            else
            {
                without.Add(code);
            }
        }

        issues.Info("source.water-bodies", $"{layer.Name}: {joined.Count} water bodies with a status; {layer.Records.Count - current.Count} older shapes left out.", layer.SourceUrl);
        if (without.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{layer.Name}: {without.Count} water bodies are not in the report and are left out: {string.Join(", ", without.Take(20))}.", layer.SourceUrl);
        }

        return joined;
    }

    /// <summary>The name for people: the source writes some with underscores.</summary>
    public static string Name(ShapeRecord shape, string code)
    {
        ArgumentNullException.ThrowIfNull(shape);
        var name = AnarHydrography.Text(shape.Attributes, "nametext") ?? AnarHydrography.Text(shape.Attributes, "nametxtint");
        return name is null ? code : string.Join(' ', name.Split(['_', ' '], StringSplitOptions.RemoveEmptyEntries));
    }

    /// <summary>The classes some water body has, in their order: the legend of a tiled layer cannot leave out an unused one itself.</summary>
    public static IReadOnlyList<OverlayCategory> Used(IReadOnlyList<OverlayCategory> classes, IEnumerable<string?> values)
    {
        var used = values.ToHashSet();
        return [.. classes.Where(c => used.Contains(c.Value))];
    }
}
