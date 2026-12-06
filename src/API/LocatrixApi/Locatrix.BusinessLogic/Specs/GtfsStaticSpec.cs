using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Specs;

// gtfs-static (ADR-0054, wave 17 G): static public-transport timetables (GTFS) counted per UAT.

/// <summary>
/// City public transport from static GTFS feeds (ADR-0054): <see cref="Datasets.GtfsStaticBuilder"/> places every
/// served stop of every feed in a UAT and publishes stops, routes and average weekday departures per UAT, with county and
/// national values over the UATs that have a feed. No city is named in C#: a new feed is one entry of <see cref="Feeds"/>.
/// </summary>
/// <param name="Notes">Published after the generated notes (each feed's calendar and what was left out).</param>
/// <param name="PartialLabel">
/// The label of the coverage-gap flag (ADR-0027) on a county or national value that adds up only the UATs with a feed.
/// </param>
public sealed record GtfsStaticSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<GtfsFeedSpecFile> Feeds,
    IReadOnlyList<LocalisedText> Notes,
    LocalisedText PartialLabel,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>One feed: a source of its own (ADR-0054), published in the catalog's sources with its licence.</summary>
/// <param name="Source">The source id (lower-case words joined by '-'), unique among every source.</param>
/// <param name="Name">The source's name in the catalog.</param>
/// <param name="Operator">Who runs the service (the catalog's publisher of the source).</param>
/// <param name="Url">The zip, downloaded at every build.</param>
/// <param name="Site">The page that offers the feed (the source's link).</param>
/// <param name="Attribution">The line shown with the data; it names the operator and the licence (or its gap).</param>
/// <param name="Checked">
/// For people, not published: when and where the licence was looked for, quoting what the site says (owner rule O16 for
/// a feed with no licence).
/// </param>
public sealed record GtfsFeedSpecFile(
    string Source,
    LocalisedText Name,
    LocalisedText Operator,
    string Url,
    string Site,
    GtfsLicenceSpecFile Licence,
    LocalisedText Attribution,
    string Checked);

/// <param name="CommercialUse">One of <see cref="Domain.Catalog.CommercialUse"/>'s values.</param>
public sealed record GtfsLicenceSpecFile(string Id, LocalisedText Name, string Url, string CommercialUse);

/// <summary>A <c>gtfs-static</c> spec as checked: texts in English (translations collected), one source per feed.</summary>
public sealed record GtfsStaticSpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<GtfsFeedSpec> Feeds,
    IReadOnlyList<string> Notes,
    string PartialLabel);

/// <summary>A feed to read: its source (licence, attribution) and the zip's URL.</summary>
public sealed record GtfsFeedSpec(SourceInfo Source, string Url);

public static partial class DatasetSpecLoader
{
    [GeneratedRegex("^https://[^\\s]+$")]
    private static partial Regex HttpsUrlRegex();

    private sealed partial class Checker
    {
        /// <summary>
        /// A <c>gtfs-static</c> file (ADR-0054): at least one feed, each with a unique source id, https URLs, a licence
        /// with a known commercial-use value and a note of the licence check; every text in every catalog language.
        /// </summary>
        public GtfsStaticSpec GtfsStatic(GtfsStaticSpecFile spec)
        {
            Common(spec.Id, spec.Category, spec.Tags);
            That(spec.Feeds.Count > 0, "'feeds' is empty.");
            Unique(spec.Feeds.Select(f => f.Source), "feed source");
            Unique(spec.Feeds.Select(f => f.Url), "feed url");
            var commercial = ConstantsOf(typeof(CommercialUse));
            var feeds = new List<GtfsFeedSpec>();
            foreach (var feed in spec.Feeds)
            {
                var where = $"feed {feed.Source}";
                That(DatasetIdRegex().IsMatch(feed.Source), $"{where}: 'source' must be lower-case words joined by '-'.");
                That(HttpsUrlRegex().IsMatch(feed.Url), $"{where}: 'url' must be an https URL.");
                That(HttpsUrlRegex().IsMatch(feed.Site), $"{where}: 'site' must be an https URL.");
                That(HttpsUrlRegex().IsMatch(feed.Licence.Url), $"{where}: the licence 'url' must be an https URL.");
                That(!string.IsNullOrWhiteSpace(feed.Licence.Id), $"{where}: the licence needs an 'id'.");
                That(commercial.Contains(feed.Licence.CommercialUse),
                    $"{where}: unknown commercialUse '{feed.Licence.CommercialUse}'; known: {string.Join(", ", commercial.Order(StringComparer.Ordinal))}.");
                That(!string.IsNullOrWhiteSpace(feed.Checked), $"{where}: 'checked' must say when and where the licence was looked for.");
                var source = new SourceInfo(
                    feed.Source,
                    Text(feed.Name, $"{where} name"),
                    Text(feed.Operator, $"{where} operator"),
                    feed.Site,
                    new Licence(feed.Licence.Id, Text(feed.Licence.Name, $"{where} licence name"), feed.Licence.Url, feed.Licence.CommercialUse),
                    Text(feed.Attribution, $"{where} attribution"));
                feeds.Add(new GtfsFeedSpec(source, feed.Url));
            }

            return new GtfsStaticSpec(
                spec.Id, Text(spec.Title, "title"), Text(spec.Description, "description"), spec.Category, spec.Tags, feeds,
                [.. spec.Notes.Select((n, index) => Text(n, $"notes[{index}]"))], Text(spec.PartialLabel, "partialLabel"));
        }
    }
}
