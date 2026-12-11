using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// The <c>osm-count</c> spec files (ADR-0036): OpenStreetMap elements with declared tags counted per UAT, read into an
/// <see cref="OsmCountSpec"/> and built by one <see cref="OsmCountBuilder"/> per file. Every tag of every indicator is
/// named in its description or in the notes. No <c>checks</c> block.
/// </summary>
public sealed partial class OsmCountKind : SpecKind<OsmCountSpecFile, OsmCountSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "osm-count";

    public override string Kind => Name;

    protected override SpecFileResult Read(OsmCountSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(file.Indicators.Count > 0, "'indicators' is empty.");
        check.Unique(file.Indicators.Select(i => i.Id), "indicator id");
        var notes = file.Notes.Select((n, index) => check.Text(n, $"notes[{index}]")).ToList();
        var indicators = new List<OsmCountIndicator>();
        foreach (var i in file.Indicators)
        {
            check.That(!string.IsNullOrWhiteSpace(i.Counted.One) && !string.IsNullOrWhiteSpace(i.Counted.Other),
                $"indicator {i.Id}: 'counted' needs the English words for one and several elements.");
            check.That(i.Match.Count > 0, $"indicator {i.Id}: 'match' needs at least one condition.");
            check.That(i.Except is null || i.Except.Count > 0, $"indicator {i.Id}: 'except' needs at least one condition.");
            foreach (var condition in i.Match.Concat(i.Except ?? []))
            {
                check.That(condition.Count > 0, $"indicator {i.Id}: a condition names no tag.");
                foreach (var (key, values) in condition)
                {
                    check.That(OsmTagRegex().IsMatch(key), $"indicator {i.Id}: '{key}' is not an OSM tag key.");
                    check.That(values.Count > 0 && values.All(v => OsmTagRegex().IsMatch(v)), $"indicator {i.Id}: tag '{key}' needs OSM values.");
                    check.Unique(values, $"value of tag '{key}' in indicator {i.Id}");
                }
            }

            var definition = check.Indicator(i.Id, i.Name, i.Description, i.Unit, Aggregation.Sum, 0, null, null) with { Kind = check.IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario };
            var filter = new OsmTagFilter(i.Match, i.Except);
            foreach (var pair in filter.Pairs)
            {
                check.That(definition.Description.Contains(pair, StringComparison.Ordinal) || notes.Any(n => n.Contains(pair, StringComparison.Ordinal)),
                    $"indicator {i.Id}: the tag {pair} must be named in its description or in the notes.");
            }

            indicators.Add(new OsmCountIndicator(definition with { DerivedLevels = OsmCountBuilder.DerivedLevels }, i.Counted.One, i.Counted.Other, filter, i.Items));
        }

        var spec = new OsmCountSpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags, indicators, notes, file.MergeNested);
        return new SpecFileResult(file.Id, file.Category, spec, [.. spec.Indicators.Select(i => i.Definition)], null);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<OsmCountSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new OsmCountBuilder(sp.GetRequiredService<OsmPoiSource>(), spec));
        }
    }

    /// <summary>An OSM tag key or value as the spec files use them: lower case, digits and <c>_ : ; -</c>.</summary>
    [GeneratedRegex("^[a-z0-9][a-z0-9_:;-]*$")]
    private static partial Regex OsmTagRegex();
}

/// <summary>
/// OpenStreetMap elements counted per UAT (ADR-0036): one indicator per set of tags, each element located by its point
/// as for the pharmacies (ADR-0018), a 0 flagged "none mapped" (ADR-0027), county and national sums.
/// </summary>
/// <param name="Notes">Published after the OpenStreetMap notes; every tag of every indicator is named in its description or here.</param>
/// <param name="MergeNested">
/// An element whose point lies inside a larger area of the same indicator (a hospital's grounds and one of its
/// buildings) is counted once, as that area; absent: every element counts.
/// </param>
public sealed record OsmCountSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<OsmCountIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    bool MergeNested = false,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>One count: the elements matching any condition of <see cref="Match"/> and none of <see cref="Except"/>.</summary>
/// <param name="Counted">The English words for one and several counted elements, used in the build report.</param>
/// <param name="Match">Conditions, any of which selects an element; a condition is tag key → accepted values, all keys required.</param>
/// <param name="Except">Conditions that leave a selected element out (same form).</param>
/// <param name="Items">
/// Publish the elements behind each UAT's count (ADR-0083): name, tag, operator, address, website, as mapped; a name that
/// reads as a person's is left out (<see cref="OsmCountItems"/>). Absent: only the count.
/// </param>
public sealed record OsmCountIndicatorSpecFile(
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    OsmCountedSpecFile Counted,
    IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>> Match,
    IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>>? Except = null,
    string? Kind = null,
    string? Scenario = null,
    bool Items = false);
