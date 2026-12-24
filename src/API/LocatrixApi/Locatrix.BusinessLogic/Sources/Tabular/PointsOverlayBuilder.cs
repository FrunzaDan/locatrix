using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// Builds the overlay of one <c>points</c> spec file (ADR-0061): reads its input, makes one point per readable row with
/// the declared properties, and places each in its lowest-level area (<see cref="LowestLevelPlacing"/>: points outside
/// every area stay on the map without one and are counted in <c>geo.outside</c>). Nothing is computed: values are the
/// source's, typed as declared. Rows without a point or an id, repeated ids, values that do not read as their type and
/// texts with bytes that are not UTF-8 are reported, never dropped silently.
/// </summary>
public sealed partial class PointsOverlayBuilder(PointsSpec spec, LowestLevelPlacing placing) : IOverlayBuilder, IDeclaresChecks, ICountrySpecific
{
    public const string MunicipalityId = "municipality";
    public const string UatId = "uat";

    /// <summary>The two properties placing adds (<see cref="LowestLevelPlacing.AddPlace"/>), declared after the file's own.</summary>
    public static readonly IReadOnlyList<OverlayProperty> PlaceProperties =
    [
        new(MunicipalityId, "Municipality (UAT)", OverlayPropertyKind.Text),
        new(UatId, "UAT code", OverlayPropertyKind.Text),
    ];

    private const int Samples = 10;

    public string OverlayId => spec.Id;

    public string CountryCode => spec.CountryCode;

    public PointsSpec Spec => spec;

    /// <summary>The <c>range</c> checks of the file's <c>checks</c> block, over the number properties (null: none).</summary>
    public DatasetChecks? Checks => spec.Checks;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var input = await TabularInput.ResolveAsync(context.Raw, spec.Source, spec.Input, context.Issues, ct);
        var columns = spec.Columns.Select(c => c.Column).Append(spec.IdColumn).Append(spec.NameColumn).Distinct(StringComparer.Ordinal).ToList();
        var rows = PointsReader.Read(input.File.ReadAllBytes(), spec.Format, columns);
        context.RowsRead = rows.Count;
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var features = Features(spec, rows, locator, context.Geography, context.Issues);
        var updated = input.Package?.Resources.FirstOrDefault(r => r.Url == input.File.Url)?.LastModified;
        var draft = new OverlayDraft(
            spec.Id, spec.Title, spec.Description, spec.Category, OverlayGeometry.Point, [spec.Source], spec.Period ?? Years(features, spec.DateProperty!),
            [.. spec.Columns.Select(c => c.Property), .. PlaceProperties], spec.Style, [input.File.Url], input.File.RetrievedAt, updated,
            spec.Notes, spec.CoordinateDecimals, spec.Tiles,
            Time: spec.DateProperty is { } date ? new OverlayTime(date, OverlayTimeResolution.Year) : null);
        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>The features of <paramref name="rows"/>, in file order; every problem goes to <paramref name="issues"/>.</summary>
    public static List<OverlayFeature> Features(
        PointsSpec spec, IReadOnlyList<PointsRow> rows, LowestLevelLocator locator, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(spec);
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(issues);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var features = new List<OverlayFeature>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        List<string> unreadable = [], repeated = [], undated = [], garbled = [];
        var invalid = spec.Columns.ToDictionary(c => c.Property.Id, _ => new List<string>(), StringComparer.Ordinal);
        var unlisted = spec.Columns.Where(c => c.Values is not null).ToDictionary(c => c.Property.Id, _ => new List<string>(), StringComparer.Ordinal);
        int unnamed = 0, outside = 0;
        foreach (var row in rows)
        {
            var id = Cell(row, spec.IdColumn);
            var problem = row.Problem
                ?? (row.Longitude is not { } x || row.Latitude is not { } y || x is < -180 or > 180 || y is < -90 or > 90 ? "no valid latitude and longitude" : null)
                ?? (id is null ? "no id" : null);
            if (problem is not null)
            {
                unreadable.Add($"row {row.Number} ({problem})");
                continue;
            }

            if (!ids.Add(id!))
            {
                repeated.Add(id!);
                continue;
            }

            var properties = new Dictionary<string, object?>(StringComparer.Ordinal);
            foreach (var column in spec.Columns)
            {
                var raw = Cell(row, column.Column);
                var value = raw is null ? null : Value(raw, column.Property.Kind, spec.Format);
                if (raw is not null && value is null)
                {
                    invalid[column.Property.Id].Add($"{id}: \"{raw}\"");
                }

                if (raw is not null && column.Values is { } words)
                {
                    if (words.TryGetValue(raw, out var word))
                    {
                        value = word;
                    }
                    else
                    {
                        unlisted[column.Property.Id].Add($"{id}: \"{raw}\"");
                    }
                }

                properties[column.Property.Id] = value;
            }

            if (spec.DateProperty is { } date && properties[date] is null)
            {
                undated.Add(id!);
                continue;
            }

            var name = Cell(row, spec.NameColumn);
            unnamed += name is null ? 1 : 0;
            if ((name ?? "").Contains('�', StringComparison.Ordinal) || properties.Values.OfType<string>().Any(v => v.Contains('�', StringComparison.Ordinal)))
            {
                garbled.Add(id!);
            }

            var point = factory.CreatePoint(new Coordinate(row.Longitude!.Value, row.Latitude!.Value));
            outside += LowestLevelPlacing.AddPlace(properties, locator, point, geography) ? 0 : 1;
            features.Add(new OverlayFeature(id!, name ?? id!, point, properties));
        }

        Report(issues, IssueCodes.ValueInvalid, unreadable, $"{unreadable.Count} rows have no point or no id and are left out");
        Report(issues, IssueCodes.DuplicateObservation, repeated, $"{repeated.Count} rows repeat an id; the first row of each id is kept, these are left out");
        Report(issues, IssueCodes.ValueInvalid, undated, $"{undated.Count} points have no readable '{spec.DateProperty}' and are left out: the map shows the layer one year at a time");
        foreach (var column in spec.Columns.Where(c => invalid[c.Property.Id].Count > 0))
        {
            var bad = invalid[column.Property.Id];
            Report(issues, IssueCodes.ValueInvalid, bad, $"{bad.Count} values of '{column.Column}' are not a {column.Property.Kind} and are left empty");
        }

        foreach (var column in spec.Columns.Where(c => unlisted.GetValueOrDefault(c.Property.Id)?.Count > 0))
        {
            var codes = unlisted[column.Property.Id];
            Report(issues, "source.unknown_code", codes, $"{codes.Count} values of '{column.Column}' are no code the layer has a word for and are shown as written");
        }

        Report(issues, IssueCodes.ValueInvalid, garbled, $"{garbled.Count} points have texts with bytes that are not UTF-8, shown as '�'");
        if (unnamed > 0)
        {
            issues.Info("source.unnamed", $"{unnamed} points have no '{spec.NameColumn}'; their id is shown instead.");
        }

        if (features.Count == 0)
        {
            throw new InvalidDataException($"No point could be read from {rows.Count} rows.");
        }

        LowestLevelPlacing.ReportOutside(issues, outside, features.Count, "points");
        return features;
    }

    /// <summary>
    /// A cell's value as its declared kind, or null when it does not read as one: a number (<see cref="PointsReader.Number"/>,
    /// in the file's decimal and thousands separators), a date (ISO 8601 day or date-time), an absolute http(s) URL, or the
    /// text itself.
    /// </summary>
    public static object? Value(string text, string kind, PointsFormatSpecFile? format = null) => kind switch
    {
        OverlayPropertyKind.Number => PointsReader.Number(text, format),
        OverlayPropertyKind.Date => IsoDate().IsMatch(text) && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out _) ? text : null,
        OverlayPropertyKind.Url => Uri.TryCreate(text, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp) ? text : null,
        _ => text,
    };

    /// <summary>The first–last year of the features' date property ("2019–2024", or "2024").</summary>
    private static string Years(IReadOnlyList<OverlayFeature> features, string property)
    {
        var years = features.Select(f => int.Parse(((string)f.Properties[property]!)[..4], CultureInfo.InvariantCulture)).ToList();
        var (first, last) = (years.Min(), years.Max());
        return first == last ? first.ToString(CultureInfo.InvariantCulture) : $"{first}–{last}";
    }

    private static string? Cell(PointsRow row, string column) =>
        row.Cells.GetValueOrDefault(column)?.Trim() is { Length: > 0 } text ? text : null;

    private static void Report(IssueLog issues, string code, List<string> items, string message)
    {
        if (items.Count > 0)
        {
            issues.Warning(code, $"{message}: {string.Join("; ", items.Take(Samples))}{(items.Count > Samples ? "; …" : "")}.");
        }
    }

    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$")]
    private static partial Regex IsoDate();
}
