using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// The <c>points</c> spec files (ADR-0061): a point overlay from a CSV with latitude and longitude columns or a GeoJSON
/// file, one <see cref="PointsOverlayBuilder"/> per file. An overlay spec lives where a dataset spec does,
/// <c>Countries/&lt;CC&gt;/Specs/&lt;category&gt;/&lt;overlay-id&gt;.json</c>, so the loader's path, id and category checks hold
/// as they are; its id is unique among datasets and overlays. It declares no indicators and takes no <c>checks</c> block.
/// </summary>
public sealed partial class PointsKind : SpecKind<PointsSpecFile, PointsSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "points";

    public const string Csv = "csv";
    public const string GeoJson = "geojson";

    /// <summary>The highest tile zoom a file may ask for (as the bespoke layers: point layers stop well below it).</summary>
    public const int MaxTileZoom = 14;

    /// <summary>Property ids every feature already has (<c>id</c>, <c>name</c>) or gets from placing.</summary>
    public static readonly IReadOnlyList<string> ReservedIds = ["id", "name", PointsOverlayBuilder.MunicipalityId, PointsOverlayBuilder.UatId];

    private static readonly IReadOnlyList<string> PropertyTypes =
        [OverlayPropertyKind.Text, OverlayPropertyKind.Number, OverlayPropertyKind.Date, OverlayPropertyKind.Url];

    public override string Kind => Name;

    protected override SpecFileResult Read(PointsSpecFile file, SpecFileChecker check)
    {
        var (countryCode, _, _) = check.Location();
        check.That(DatasetIdRegex().IsMatch(file.Id), $"id '{file.Id}' must be lower-case words joined by '-'.");
        check.That(KnownCategories.Contains(file.Category),
            $"unknown category '{file.Category}'; known: {string.Join(", ", KnownCategories.Order(StringComparer.Ordinal))}.");
        check.That(SourceFiles.Embedded.Any(s => s.Id == file.Source), $"'source' '{file.Source}' is no *.source.json id.");
        TabularInput.Check(file.Input, check, "input: ");
        CheckFormat(file.Format, check);
        check.That(!string.IsNullOrWhiteSpace(file.IdColumn) && !string.IsNullOrWhiteSpace(file.NameColumn), "'idColumn' and 'nameColumn' must name columns.");
        check.That(file.CoordinateDecimals is >= 0 and <= 7, "'coordinateDecimals' must be 0–7.");
        check.Unique(file.Properties.Select(p => p.Id), "property id");
        var columns = file.Properties.Select(p => Column(p, check)).ToList();
        var byId = columns.ToDictionary(c => c.Property.Id, c => c.Property.Kind, StringComparer.Ordinal);
        check.That((file.Period is null) != (file.DateProperty is null), "give either 'period' (one period) or 'dateProperty' (one year at a time), not both or neither.");
        check.That(file.Period is null || !string.IsNullOrWhiteSpace(file.Period), "'period' is empty.");
        check.That(file.DateProperty is null || byId.GetValueOrDefault(file.DateProperty) == OverlayPropertyKind.Date,
            $"'dateProperty' '{file.DateProperty}' must be a declared property of type 'date'.");
        if (file.Tiles is { } tiles)
        {
            check.That(tiles.MinZoom >= 0 && tiles.MinZoom <= tiles.MaxZoom && tiles.MaxZoom <= MaxTileZoom,
                $"'tiles' needs 0 ≤ minZoom ≤ maxZoom ≤ {MaxTileZoom}.");
        }

        var spec = new PointsSpec(
            file.Id, countryCode, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Source,
            file.Input, file.Format, file.IdColumn, file.NameColumn, columns, Style(file.Style, byId, check),
            [.. file.Notes.Select((n, i) => check.Text(n, $"notes[{i}]"))], file.CoordinateDecimals, file.Period, file.DateProperty,
            file.Tiles is { } t ? new OverlayTileSpec(t.MinZoom, t.MaxZoom) : null);
        return new SpecFileResult(file.Id, file.Category, spec, [], null);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<PointsSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IOverlayBuilder>(sp => new PointsOverlayBuilder(spec, sp.GetRequiredService<LowestLevelPlacing>()));
        }
    }

    private static void CheckFormat(PointsFormatSpecFile format, SpecFileChecker check)
    {
        check.That(format.Type is Csv or GeoJson, $"format 'type' '{format.Type}' is unknown; known: {Csv}, {GeoJson}.");
        if (format.Type == Csv)
        {
            check.That(!string.IsNullOrWhiteSpace(format.Latitude) && !string.IsNullOrWhiteSpace(format.Longitude) && format.Latitude != format.Longitude,
                "a csv format needs two different columns 'latitude' and 'longitude'.");
            check.That(format.Delimiter is null || format.Delimiter.Length == 1, "'delimiter' must be one character.");
        }
        else
        {
            check.That(format.Latitude is null && format.Longitude is null && format.Delimiter is null,
                "a geojson format takes no 'latitude', 'longitude' or 'delimiter': the points are the features' geometries.");
        }
    }

    private static PointsColumn Column(PointsPropertySpecFile p, SpecFileChecker check)
    {
        var where = $"property {p.Id}";
        check.That(PropertyIdRegex().IsMatch(p.Id), $"{where}: the id must be lowerCamelCase.");
        check.That(!ReservedIds.Contains(p.Id), $"{where}: the id is reserved ({string.Join(", ", ReservedIds)}).");
        check.That(!string.IsNullOrWhiteSpace(p.Column), $"{where}: 'column' is empty.");
        check.That(PropertyTypes.Contains(p.Type), $"{where}: unknown type '{p.Type}'; known: {string.Join(", ", PropertyTypes)}.");
        var number = p.Type == OverlayPropertyKind.Number;
        check.That(number || (p.Unit is null && p.Decimals is null), $"{where}: 'unit' and 'decimals' are for numbers only.");
        check.That(p.Decimals is null or >= 0 and <= 6, $"{where}: 'decimals' must be 0–6.");
        return new PointsColumn(p.Column, new OverlayProperty(
            p.Id, check.Text(p.Name, $"{where} name"), p.Type, p.Unit is null ? null : check.Text(p.Unit, $"{where} unit"), p.Decimals));
    }

    private static OverlayStyle Style(PointsStyleSpecFile? style, Dictionary<string, string> kinds, SpecFileChecker check)
    {
        if (style is null)
        {
            return new OverlayStyle();
        }

        check.That(style.ColorBy is null || kinds.GetValueOrDefault(style.ColorBy) == OverlayPropertyKind.Text, $"style: 'colorBy' '{style.ColorBy}' must be a declared text property.");
        check.That((style.ColorBy is null) == (style.Categories is null), "style: 'colorBy' and 'categories' go together.");
        check.That(style.Categories is null || style.Categories.Count > 0, "style: 'categories' is empty.");
        check.Unique(style.Categories?.Select(c => c.Value) ?? [], "category value");
        var severities = style.Categories?.Count(c => c.Severity is not null) ?? 0;
        check.That(severities == 0 || severities == style.Categories!.Count, "style: give every category a 'severity' or none.");
        check.That(style.Categories?.All(c => c.Severity is null or >= 1 and <= 3) ?? true, "style: a 'severity' is 1–3.");
        check.That(style.SizeBy is null || kinds.GetValueOrDefault(style.SizeBy) == OverlayPropertyKind.Number, $"style: 'sizeBy' '{style.SizeBy}' must be a declared number property.");
        check.That((style.SizeBy is null) == (style.SizeDomain is null), "style: 'sizeBy' and 'sizeDomain' go together.");
        check.That(style.SizeDomain is null || (style.SizeDomain.Count == 2 && style.SizeDomain.All(double.IsFinite) && style.SizeDomain[0] < style.SizeDomain[1]),
            "style: 'sizeDomain' is two increasing numbers.");
        check.That(style.Measures?.All(m => kinds.GetValueOrDefault(m) == OverlayPropertyKind.Number) ?? true, "style: every 'measures' entry must be a declared number property.");
        check.That(style.Ordered is null || style.Categories is not null, "style: 'ordered' needs 'categories'.");
        check.That(style.Hue is null || OverlayHue.All.Contains(style.Hue), $"style: unknown hue '{style.Hue}'; known: {string.Join(", ", OverlayHue.All)}.");
        var categories = style.Categories?.Select(c => new OverlayCategory(c.Value, check.Text(c.Label, $"category {c.Value} label"), c.Severity)).ToList();
        return new OverlayStyle(style.ColorBy, categories, style.SizeBy, style.SizeDomain?.ToArray(), style.Measures, style.Ordered, style.Hue);
    }

    [GeneratedRegex("^[a-z][A-Za-z0-9]*$")]
    private static partial Regex PropertyIdRegex();
}
