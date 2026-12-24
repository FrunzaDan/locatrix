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
/// as they are; its id is unique among datasets and overlays. It declares no indicators; its optional <c>checks</c> block (ADR-0055 amendment) takes <c>range</c> only, over the number properties.
/// </summary>
public sealed partial class PointsKind : SpecKind<PointsSpecFile, PointsSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "points";

    public const string Csv = "csv";
    public const string GeoJson = "geojson";

    /// <summary>The highest tile zoom a file may ask for (as the bespoke layers: point layers stop well below it).</summary>
    public const int MaxTileZoom = 14;

    /// <summary>The decimal marks a csv file may declare ('.' when absent).</summary>
    public static readonly IReadOnlyList<string> DecimalSeparators = [".", ","];

    /// <summary>The thousands separators a csv file may declare (none when absent).</summary>
    public static readonly IReadOnlyList<string> ThousandsSeparators = [",", ".", " "];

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

        var checks = Checks(file.Checks, file.Id, columns, check);
        var spec = new PointsSpec(
            file.Id, countryCode, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Source,
            file.Input, file.Format, file.IdColumn, file.NameColumn, columns, Style(file.Style, byId, check),
            [.. file.Notes.Select((n, i) => check.Text(n, $"notes[{i}]"))], file.CoordinateDecimals, file.Period, file.DateProperty,
            file.Tiles is { } t ? new OverlayTileSpec(t.MinZoom, t.MaxZoom) : null, checks);
        return new SpecFileResult(file.Id, file.Category, spec, [], null);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<PointsSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IOverlayBuilder>(sp => new PointsOverlayBuilder(spec, sp.GetRequiredService<LowestLevelPlacing>()));
        }
    }

    /// <summary>
    /// The file's <c>checks</c> block: an overlay has no periods, levels or additive indicators, so only <c>range</c> applies, over
    /// the number properties (named as indicators). The same resolver as a dataset's checks validates it.
    /// </summary>
    private static DatasetChecks? Checks(SpecChecksFile? file, string id, IReadOnlyList<PointsColumn> columns, SpecFileChecker check)
    {
        if (file is null)
        {
            return null;
        }

        check.That(file.Range is not null && file.SumsTo is null && file.Coverage is null && file.NoRepeatedPeriod is null && file.Step is null,
            "checks: a points file takes 'range' only (an overlay has no periods or levels to sum, cover or repeat).");
        check.That(file.Range?.All(r => r.Levels is null) ?? true, "checks: 'levels' does not apply to an overlay.");
        var numbers = columns.Select(c => c.Property).Where(p => p.Kind == OverlayPropertyKind.Number)
            .Select(p => new IndicatorDefinition(p.Id, p.Name, p.Name, "", Aggregation.None, p.Decimals ?? 0, [])).ToList();
        check.That(numbers.Count > 0, "checks: the file declares no number property to check.");
        return numbers.Count > 0 && file.Range is not null ? SpecChecks.Resolve(id, file, numbers, check.Fail) : null;
    }

    private static void CheckFormat(PointsFormatSpecFile format, SpecFileChecker check)
    {
        check.That(format.Type is Csv or GeoJson, $"format 'type' '{format.Type}' is unknown; known: {Csv}, {GeoJson}.");
        if (format.Type == Csv)
        {
            check.That(!string.IsNullOrWhiteSpace(format.Latitude) && !string.IsNullOrWhiteSpace(format.Longitude) && format.Latitude != format.Longitude,
                "a csv format needs two different columns 'latitude' and 'longitude'.");
            check.That(format.Delimiter is null || format.Delimiter.Length == 1, "'delimiter' must be one character.");
            check.That(format.DecimalSeparator is null || DecimalSeparators.Contains(format.DecimalSeparator),
                $"'decimalSeparator' '{format.DecimalSeparator}' is unknown; known: {string.Join(", ", DecimalSeparators.Select(s => $"'{s}'"))}.");
            check.That(format.ThousandsSeparator is null || ThousandsSeparators.Contains(format.ThousandsSeparator),
                $"'thousandsSeparator' '{format.ThousandsSeparator}' is unknown; known: {string.Join(", ", ThousandsSeparators.Select(s => $"'{s}'"))}.");
            check.That(format.ThousandsSeparator is null || format.ThousandsSeparator != (format.DecimalSeparator ?? "."),
                "'thousandsSeparator' must differ from the decimal separator ('.' when 'decimalSeparator' is absent).");
        }
        else
        {
            check.That(format.Latitude is null && format.Longitude is null && format.Delimiter is null,
                "a geojson format takes no 'latitude', 'longitude' or 'delimiter': the points are the features' geometries.");
            check.That(format.DecimalSeparator is null && format.ThousandsSeparator is null,
                "a geojson format takes no 'decimalSeparator' or 'thousandsSeparator': its numbers are JSON numbers.");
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
        check.That(p.Values is null || p.Type == OverlayPropertyKind.Text, $"{where}: 'values' is for text only.");
        check.That(p.Values is null || (p.Values.Count > 0 && p.Values.All(v => !string.IsNullOrWhiteSpace(v.Key) && !string.IsNullOrWhiteSpace(v.Value))), $"{where}: 'values' needs a word for each code.");
        return new PointsColumn(p.Column, new OverlayProperty(
            p.Id, check.Text(p.Name, $"{where} name"), p.Type, p.Unit is null ? null : check.Text(p.Unit, $"{where} unit"), p.Decimals), p.Values);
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
        foreach (var icon in (style.Categories ?? []).Select(c => c.Icon).Prepend(style.Icon).OfType<string>())
        {
            check.That(OverlayIcon.IsName(icon), $"style: the icon '{icon}' is no Material Symbols name ({OverlayIcon.Pattern}).");
        }

        var categories = style.Categories?.Select(c => new OverlayCategory(c.Value, check.Text(c.Label, $"category {c.Value} label"), c.Severity, c.Icon)).ToList();
        return new OverlayStyle(style.ColorBy, categories, style.SizeBy, style.SizeDomain?.ToArray(), style.Measures, style.Ordered, style.Hue, style.Icon);
    }

    [GeneratedRegex("^[a-z][A-Za-z0-9]*$")]
    private static partial Regex PropertyIdRegex();
}
