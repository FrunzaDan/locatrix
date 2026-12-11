using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>
/// The <c>gtfs-static</c> spec files (ADR-0054): static public-transport timetables counted per UAT, read into a
/// <see cref="GtfsStaticSpec"/> and built by one <see cref="GtfsStaticBuilder"/> per file. At least one feed, each with a
/// unique source id, https URLs, a licence with a known commercial-use value and a note of the licence check; every
/// text in every catalog language. The builder declares the indicators; the optional <c>checks</c> block (ADR-0055 amendment) is read against them.
/// </summary>
public sealed partial class GtfsStaticKind : SpecKind<GtfsStaticSpecFile, GtfsStaticSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "gtfs-static";

    public override string Kind => Name;

    protected override SpecFileResult Read(GtfsStaticSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(file.Feeds.Count > 0, "'feeds' is empty.");
        check.Unique(file.Feeds.Select(f => f.Source), "feed source");
        check.Unique(file.Feeds.Select(f => f.Url), "feed url");
        var commercial = ConstantsOf(typeof(CommercialUse));
        var feeds = new List<GtfsFeedSpec>();
        foreach (var feed in file.Feeds)
        {
            var where = $"feed {feed.Source}";
            check.That(DatasetIdRegex().IsMatch(feed.Source), $"{where}: 'source' must be lower-case words joined by '-'.");
            check.That(HttpsUrlRegex().IsMatch(feed.Url), $"{where}: 'url' must be an https URL.");
            check.That(HttpsUrlRegex().IsMatch(feed.Site), $"{where}: 'site' must be an https URL.");
            check.That(HttpsUrlRegex().IsMatch(feed.Licence.Url), $"{where}: the licence 'url' must be an https URL.");
            check.That(!string.IsNullOrWhiteSpace(feed.Licence.Id), $"{where}: the licence needs an 'id'.");
            check.That(commercial.Contains(feed.Licence.CommercialUse),
                $"{where}: unknown commercialUse '{feed.Licence.CommercialUse}'; known: {string.Join(", ", commercial.Order(StringComparer.Ordinal))}.");
            check.That(!string.IsNullOrWhiteSpace(feed.Checked), $"{where}: 'checked' must say when and where the licence was looked for.");
            check.That(feed.Logo?.Problem() is null, $"{where}: {feed.Logo?.Problem()}");
            var source = new SourceInfo(
                feed.Source,
                check.Text(feed.Name, $"{where} name"),
                check.Text(feed.Operator, $"{where} operator"),
                feed.Site,
                new Licence(feed.Licence.Id, check.Text(feed.Licence.Name, $"{where} licence name"), feed.Licence.Url, feed.Licence.CommercialUse),
                check.Text(feed.Attribution, $"{where} attribution"),
                LogoHint: feed.Logo?.ToHint());
            feeds.Add(new GtfsFeedSpec(source, feed.Url));
        }

        var spec = new GtfsStaticSpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags, feeds,
            [.. file.Notes.Select((n, index) => check.Text(n, $"notes[{index}]"))], check.Text(file.PartialLabel, "partialLabel"), file.Items);
        return new SpecFileResult(file.Id, file.Category, spec, [GtfsStaticBuilder.Stops, GtfsStaticBuilder.Routes, GtfsStaticBuilder.DeparturesPerWeekday], file.Checks);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<GtfsStaticSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new GtfsStaticBuilder(spec, sp.GetRequiredService<LowestLevelPlacing>(), sp.GetRequiredService<TimeProvider>()));
        }
    }

    [GeneratedRegex("^https://[^\\s]+$")]
    private static partial Regex HttpsUrlRegex();
}

/// <summary>
/// City public transport from static GTFS feeds (ADR-0054): <see cref="GtfsStaticBuilder"/> places every
/// served stop of every feed in a UAT and publishes stops, routes and average weekday departures per UAT, with county and
/// national values over the UATs that have a feed. No city is named in C#: a new feed is one entry of <see cref="Feeds"/>.
/// </summary>
/// <param name="Notes">Published after the generated notes (each feed's calendar and what was left out).</param>
/// <param name="PartialLabel">
/// The label of the coverage-gap flag (ADR-0027) on a county or national value that adds up only the UATs with a feed.
/// </param>
/// <param name="Items">
/// Publish the stops behind each UAT's stop count (ADR-0083): the stop's name, its feed and id, the agencies whose routes
/// call there. Routes and departures never get records (a county counts a route once; departures are averages).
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
    SpecChecksFile? Checks = null,
    bool Items = false,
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
/// <param name="Logo">Where the operator's logo is looked for (ADR-0085); absent: on <paramref name="Site"/>.</param>
public sealed record GtfsFeedSpecFile(
    string Source,
    LocalisedText Name,
    LocalisedText Operator,
    string Url,
    string Site,
    GtfsLicenceSpecFile Licence,
    LocalisedText Attribution,
    string Checked,
    SourceLogoFile? Logo = null);

/// <param name="CommercialUse">One of <see cref="Domain.Catalog.CommercialUse"/>'s values.</param>
public sealed record GtfsLicenceSpecFile(string Id, LocalisedText Name, string Url, string CommercialUse);

/// <summary>A <c>gtfs-static</c> spec as checked: texts in English (translations collected), one source per feed.</summary>
/// <param name="Items">Whether the stops behind each UAT's stop count are published (ADR-0083).</param>
public sealed record GtfsStaticSpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<GtfsFeedSpec> Feeds,
    IReadOnlyList<string> Notes,
    string PartialLabel,
    bool Items = false);

/// <summary>A feed to read: its source (licence, attribution) and the zip's URL.</summary>
public sealed record GtfsFeedSpec(SourceInfo Source, string Url);
