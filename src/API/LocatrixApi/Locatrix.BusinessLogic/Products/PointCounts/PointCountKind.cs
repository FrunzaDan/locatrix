using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Products.PointCounts;

/// <summary>
/// The <c>point-count</c> spec files (ADR-0045): the points of a published overlay counted per UAT and year, read into a
/// <see cref="PointCountSpec"/> and built by one <see cref="PointCountBuilder"/> per file. An overlay id, a zero rule (a
/// label for <c>coverage-gap</c> only), a date property or a snapshot period (one, not both), plausible years, filters
/// with exactly one test each, named in the indicator's description or the notes. The overlay's properties are checked
/// against its builder when the pipeline is put together (<see cref="PointCountBuilder.Check"/>). No <c>checks</c> block.
/// </summary>
public sealed partial class PointCountKind : SpecKind<PointCountSpecFile, PointCountSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "point-count";

    public override string Kind => Name;

    protected override SpecFileResult Read(PointCountSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(DatasetIdRegex().IsMatch(file.Overlay), $"'overlay' '{file.Overlay}' is not an overlay id.");
        check.That(PointCountZero.All.Contains(file.Zero), $"unknown zero rule '{file.Zero}'; known: {string.Join(", ", PointCountZero.All)}.");
        check.That((file.Zero == PointCountZero.CoverageGap) == (file.ZeroLabel is not null),
            "'zeroLabel' (the flag's label) is required with zero 'coverage-gap' and refused with 'none-recorded'.");
        check.That((file.DateProperty is null) != (file.SnapshotPeriod is null),
            "give either 'dateProperty' (counts per year) or 'snapshotPeriod' (one period), not both or neither.");
        check.That(file.DateProperty is null || !string.IsNullOrWhiteSpace(file.DateProperty), "'dateProperty' is empty.");
        check.That(file.SnapshotPeriod is null || SnapshotYearRegex().IsMatch(file.SnapshotPeriod),
            $"'snapshotPeriod' '{file.SnapshotPeriod}' is not a year (such as 2024).");
        check.Years(file.FromYear, file.ToYear, "");
        check.That(file.DateProperty is not null || (file.FromYear is null && file.ToYear is null), "'fromYear' and 'toYear' need a 'dateProperty'.");
        check.That(file.Indicators.Count > 0, "'indicators' is empty.");
        check.Unique(file.Indicators.Select(i => i.Id), "indicator id");
        var notes = file.Notes.Select((n, index) => check.Text(n, $"notes[{index}]")).ToList();
        var zeroLabel = file.ZeroLabel is null ? null : check.Text(file.ZeroLabel, "zeroLabel");
        var indicators = new List<PointCountIndicator>();
        foreach (var i in file.Indicators)
        {
            check.That(!string.IsNullOrWhiteSpace(i.Counted.One) && !string.IsNullOrWhiteSpace(i.Counted.Other),
                $"indicator {i.Id}: 'counted' needs the English words for one and several features.");
            check.Years(i.FromYear, i.ToYear, $"indicator {i.Id}: ");
            check.That(file.DateProperty is not null || (i.FromYear is null && i.ToYear is null), $"indicator {i.Id}: 'fromYear' and 'toYear' need a 'dateProperty'.");
            check.That(i.Filters is null || i.Filters.Count > 0, $"indicator {i.Id}: 'filters' is empty; leave it out to count every feature.");
            var filters = new List<PointCountFilter>();
            foreach (var f in i.Filters ?? [])
            {
                check.That(!string.IsNullOrWhiteSpace(f.Property), $"indicator {i.Id}: a filter names no 'property'.");
                var tests = (f.EqualTo is null ? 0 : 1) + (f.OneOf is null ? 0 : 1) + (f.AtLeast is null ? 0 : 1) + (f.AtMost is null ? 0 : 1);
                check.That(tests == 1, $"indicator {i.Id}: the filter on '{f.Property}' needs exactly one of 'equals', 'in', 'atLeast', 'atMost'.");
                check.That(f.OneOf is null || (f.OneOf.Count > 0 && f.OneOf.All(v => v.Length > 0)), $"indicator {i.Id}: 'in' on '{f.Property}' needs values.");
                check.That(f.AtLeast is null || double.IsFinite(f.AtLeast.Value), $"indicator {i.Id}: 'atLeast' must be a number.");
                check.That(f.AtMost is null || double.IsFinite(f.AtMost.Value), $"indicator {i.Id}: 'atMost' must be a number.");
                check.Unique(f.OneOf ?? [], $"value of 'in' on '{f.Property}' in indicator {i.Id}");
                filters.Add(new PointCountFilter(f.Property, f.EqualTo, f.OneOf, f.AtLeast, f.AtMost));
            }

            var definition = check.Indicator(i.Id, i.Name, i.Description, i.Unit, Aggregation.Sum, 0, null, i.Direction) with
            {
                Kind = check.IndicatorKindOf(i.Id, i.Kind, i.Scenario),
                Scenario = i.Scenario,
                DerivedLevels = PointCountBuilder.DerivedLevels,
            };
            foreach (var value in filters.SelectMany(f => f.Values))
            {
                check.That(definition.Description.Contains(value, StringComparison.Ordinal) || notes.Any(n => n.Contains(value, StringComparison.Ordinal)),
                    $"indicator {i.Id}: the filter value '{value}' must be named in its description or in the notes.");
            }

            indicators.Add(new PointCountIndicator(definition, i.Counted.One, i.Counted.Other, filters, i.FromYear, i.ToYear));
        }

        PointCountItems? items = null;
        if (file.Items is { } listed)
        {
            var fields = listed.Fields ?? new Dictionary<string, string>();
            foreach (var (field, property) in fields)
            {
                check.That(ItemFields.All.Contains(field, StringComparer.Ordinal), $"items: '{field}' is not a record field; known: {string.Join(", ", ItemFields.All)}.");
                check.That(!string.IsNullOrWhiteSpace(property), $"items: the field '{field}' names no property.");
            }

            check.That(listed.Url is null || !string.IsNullOrWhiteSpace(listed.Url), "items: 'url' is empty; leave it out for records without a link.");
            items = new PointCountItems(listed.Name, listed.Url, fields);
        }

        var spec = new PointCountSpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags, file.Overlay,
            file.DateProperty, file.SnapshotPeriod, file.Zero, zeroLabel, file.FromYear, file.ToYear, indicators, notes, check.FilePath, items);
        return new SpecFileResult(file.Id, file.Category, spec, [.. spec.Indicators.Select(i => i.Definition)], null);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<PointCountSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDerivedDatasetBuilder>(sp => new PointCountBuilder(spec, sp.GetServices<IOverlayBuilder>()));
        }
    }

    [GeneratedRegex("^(18|19|20|21)[0-9]{2}$")]
    private static partial Regex SnapshotYearRegex();
}

/// <summary>
/// The features of a published overlay of the same build counted per UAT (their <c>uat</c> property) and year (ADR-0045):
/// one indicator per set of <see cref="PointCountIndicatorSpecFile.Filters"/>, UAT rows for every UAT and covered year
/// (0 under the <see cref="Zero"/> rule), county, region and national sums.
/// </summary>
/// <param name="Overlay">The overlay id, built by the same pipeline; its <c>uat</c> property locates each point.</param>
/// <param name="DateProperty">A <c>date</c> property of the overlay whose year is the period; absent: one snapshot period, <see cref="SnapshotPeriod"/>.</param>
/// <param name="SnapshotPeriod">The period of a count without <see cref="DateProperty"/> (e.g. "2024"); refused with a date property.</param>
/// <param name="Zero">
/// <c>none-recorded</c>: the source covers the whole country in each covered year, so a UAT without a point gets 0;
/// <c>coverage-gap</c>: the 0 carries a flag (ADR-0027, labelled <see cref="ZeroLabel"/>) and is never ranked.
/// </param>
/// <param name="ZeroLabel">The flag's label of a <c>coverage-gap</c> zero ("none recorded on Wikidata"); refused with <c>none-recorded</c>.</param>
/// <param name="FromYear">The first year counted; absent: the first year of a matching feature.</param>
/// <param name="ToYear">The last year counted; absent: the last year that ended before the overlay's source was read.</param>
/// <param name="Items">Publish the points behind each UAT's count (ADR-0083); absent: only the counts.</param>
public sealed record PointCountSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string Overlay,
    string Zero,
    IReadOnlyList<PointCountIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    string? DateProperty = null,
    string? SnapshotPeriod = null,
    LocalisedText? ZeroLabel = null,
    int? FromYear = null,
    int? ToYear = null,
    PointCountItemsSpecFile? Items = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>
/// The records behind the counts (ADR-0083): one per counted point, its <c>id</c> as the record's reference. Absent: only
/// the counts (fire detections stay so, owner 2026-12-11).
/// </summary>
/// <param name="Name">Whether the point's <c>name</c> is the record's name (a monument's label); false for points whose name is only a description.</param>
/// <param name="Url">A <c>url</c> property of the overlay: the record's page at its source (a Wikidata item, a USGS event page).</param>
/// <param name="Fields">Record field id (<see cref="ItemFields"/>) → the overlay property whose value it shows, as published.</param>
public sealed record PointCountItemsSpecFile(bool Name = false, string? Url = null, IReadOnlyDictionary<string, string>? Fields = null);

/// <summary>One count: the overlay's features that pass every filter of <see cref="Filters"/> (none: every feature).</summary>
/// <param name="Counted">The English words for one and several counted features, used in the build report.</param>
/// <param name="FromYear">This indicator's first year, when later than the file's (a second instrument that starts later).</param>
/// <param name="ToYear">This indicator's last year, when earlier than the file's.</param>
public sealed record PointCountIndicatorSpecFile(
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    OsmCountedSpecFile Counted,
    IReadOnlyList<PointCountFilterSpecFile>? Filters = null,
    int? FromYear = null,
    int? ToYear = null,
    string? Kind = null,
    string? Scenario = null,
    string? Direction = null);

/// <summary>
/// One condition on a feature property: exactly one of <see cref="EqualTo"/> (<c>equals</c>), <see cref="OneOf"/>
/// (<c>in</c>), <see cref="AtLeast"/>, <see cref="AtMost"/>. Text tests compare the property's text; number tests need a
/// <c>number</c> property. A feature without the property fails the condition.
/// </summary>
public sealed record PointCountFilterSpecFile(
    string Property,
    [property: JsonPropertyName("equals")] string? EqualTo = null,
    [property: JsonPropertyName("in")] IReadOnlyList<string>? OneOf = null,
    double? AtLeast = null,
    double? AtMost = null);
