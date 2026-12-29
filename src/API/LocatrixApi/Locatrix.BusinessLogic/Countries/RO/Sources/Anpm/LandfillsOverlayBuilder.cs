using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.PointCounts;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary><c>ro-landfills</c>: the municipal landfills that meet the EU's rules, with the UAT each lies in, from ANPM's list of January 2023.</summary>
public sealed class LandfillsOverlayBuilder(LowestLevelPlacing placing) : IOverlayBuilder, IDeclaredOverlayProperties, IRomaniaSpecific
{
    public const string PackageName = "depozitare-deseuri";
    public const string Period = "2023";

    public string OverlayId => "ro-landfills";

    public IReadOnlyList<OverlayProperty> DeclaredProperties { get; } =
        [new OverlayProperty("operator", "Run by", OverlayPropertyKind.Text), OsmLayers.MunicipalityProperty, OsmLayers.UatProperty];

    /// <summary>One landfill as listed.</summary>
    public sealed record Landfill(string Id, string Name, string County, string? Operator, double Latitude, double Longitude);

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var package = await new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);

        // The list of 2024 is linked from www.anpm.ro, which did not resolve on 2026-12-29: only files on data.gov.ro are read.
        var resource = package.Resources.Where(r => r.Url.StartsWith("https://data.gov.ro/", StringComparison.Ordinal)).ToList() is [var one]
            ? one : throw new InvalidDataException($"{PackageName}: expected one file on data.gov.ro (the list of January 2023); read the new one before using it.");
        if (resource.Name?.Contains("ianuarie 2023", StringComparison.OrdinalIgnoreCase) != true)
        {
            throw new InvalidDataException($"{PackageName}: the file is now '{resource.Name}'; update the period.");
        }

        var file = await context.Raw.GetAsync("data-gov-ro", resource.Url, ct);
        var landfills = Read(XlsxReader.ReadFirstSheet(file.ReadAllBytes()), context.Issues);
        context.RowsRead = landfills.Count;
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var outside = 0;
        var features = new List<OverlayFeature>(landfills.Count);
        foreach (var l in landfills)
        {
            var point = factory.CreatePoint(new Coordinate(l.Longitude, l.Latitude));
            var properties = new Dictionary<string, object?> { ["operator"] = l.Operator };
            outside += LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography) ? 0 : 1;
            features.Add(new OverlayFeature(l.Id, l.Name, point, properties));
        }

        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "landfills", UatBoundaryBuilder.ServiceUrl);
        var draft = new OverlayDraft(
            OverlayId,
            "Landfills for household waste",
            "The landfills for household waste that met the EU's rules in January 2023, from the list of the National Environmental Protection Agency (ANPM).",
            Categories.Environment,
            OverlayGeometry.Point,
            [SourceRegistry.AnpmLandfills.Id],
            Period,
            DeclaredProperties,
            new OverlayStyle(Icon: "delete"),
            [resource.Url],
            file.RetrievedAt,
            resource.LastModified ?? package.MetadataModified,
            [
                "Only landfills that meet the EU's rules are on the list. Old rubbish dumps, closed landfills and those for industrial waste are not.",
                "The list is of January 2023. ANPM has a newer one on its own site, which could not be reached when this was built.",
                "The municipality is found by Clar from the landfill's position in ANCPI's boundaries. It can differ from the landfill's name.",
            ],
            Decimals: 5);
        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>The rows of the list; one without a usable position is left out and reported. Public for tests.</summary>
    public static List<Landfill> Read(IReadOnlyList<string[]> rows, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(issues);
        var header = rows.Select((r, i) => (Row: r, Index: i)).FirstOrDefault(r => r.Row.Any(c => c?.Trim() == "Depozit"), (Row: [], Index: -1));
        int Column(string start) => Array.FindIndex(header.Row, c => c?.Trim().StartsWith(start, StringComparison.Ordinal) == true) is var i and >= 0
            ? i : throw new InvalidDataException($"{PackageName}: no column '{start}'; the layout changed.");
        int number = Column("Nr."), county = Column("Judet"), name = Column("Depozit"), run = Column("Operator"), lat = Column("Latitudine"), lon = Column("Longitudine");
        var landfills = new List<Landfill>();
        foreach (var row in rows.Skip(header.Index + 1))
        {
            string Cell(int i) => i < row.Length ? string.Join(' ', (row[i] ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)) : "";
            if (Cell(name).Length == 0)
            {
                continue;
            }

            if (!Numbers.TryParseFinite(Cell(lat), out var y) || !Numbers.TryParseFinite(Cell(lon), out var x) || y is < 43 or > 49 || x is < 20 or > 30)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"The landfill {Cell(name)} ({Cell(county)}) has the position '{Cell(lat)}', '{Cell(lon)}'; left out.");
                continue;
            }

            landfills.Add(new Landfill($"landfill-{Cell(number)}", Cell(name), Cell(county), Cell(run) is { Length: > 0 } o ? o : null, y, x));
        }

        return landfills;
    }
}
