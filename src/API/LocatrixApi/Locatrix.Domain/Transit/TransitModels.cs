using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Timetables;

namespace Locatrix.Domain.Transit;

/// <summary>
/// <c>transit/&lt;CC&gt;/index.json</c> (ADR-0074): the country's city transit feeds whose scheduled trips are published,
/// one file each, so the app loads only the cities in view. What the operators' static GTFS timetables plan, never where
/// a vehicle is: no delay, no live position.
/// </summary>
/// <param name="Version">
/// <c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.
/// </param>
/// <param name="CountryCode">The country the files belong to.</param>
/// <param name="TimeZone">The IANA time zone the feeds' times are in ("Europe/Bucharest").</param>
/// <param name="Feeds">Each feed published, with its file, extent and validity.</param>
/// <param name="Credits">The sources' credits (ADR-0025): every feed's source and licence.</param>
public sealed record TransitIndexArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    string TimeZone,
    IReadOnlyList<TransitFeedEntry> Feeds,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One city transit feed in the index.</summary>
/// <param name="Id">The feed's source registry id ("gtfs-ro-timisoara").</param>
/// <param name="Name">The city and operator as shown ("Timișoara · STPT").</param>
/// <param name="SourceId">The source registry id of the feed's licence (in <see cref="TransitIndexArtifact.Credits"/>).</param>
/// <param name="Path">The feed's file, relative to the data root (<c>transit/RO/gtfs-ro-timisoara.json</c>).</param>
/// <param name="Bbox">[west, south, east, north] of the feed's published stops.</param>
/// <param name="ValidFrom">The first day of the feed's calendar, <c>yyyy-MM-dd</c>.</param>
/// <param name="ValidTo">The last day of the feed's calendar, <c>yyyy-MM-dd</c>.</param>
/// <param name="Stops">How many stops the file holds.</param>
/// <param name="Trips">How many trips the file holds.</param>
/// <param name="Modes">The route modes it has ("bus", "tram", "trolleybus", …), sorted.</param>
public sealed record TransitFeedEntry(
    string Id,
    string Name,
    string SourceId,
    string Path,
    double[] Bbox,
    string ValidFrom,
    string ValidTo,
    int Stops,
    int Trips,
    IReadOnlyList<string> Modes);

/// <summary>
/// <c>transit/&lt;CC&gt;/&lt;feed&gt;.json</c> (ADR-0074): one city's scheduled trips from its static GTFS feed, compact:
/// stops and routes listed once, and since contract version 5 also what trips repeat: their route, headsign and stops
/// (<paramref name="Patterns"/>) and the time from each stop to the next (<paramref name="Profiles"/>). Trip
/// <c>[p, f, s, t]</c> runs pattern <c>p</c> on the dates of service <c>s</c>: it is at the pattern's first stop at
/// <c>t</c> and at each next one the next number of profile <c>f</c> later. Times are seconds from midnight of the
/// service date (past 86,400 after midnight): the departure, the arrival at the last stop. No personal data exists in it.
/// </summary>
/// <param name="Version">See <see cref="TransitIndexArtifact.Version"/>.</param>
/// <param name="Id">The feed's source registry id.</param>
/// <param name="Name">The city and operator as shown.</param>
/// <param name="SourceId">The source registry id of the feed's licence.</param>
/// <param name="TimeZone">The IANA time zone of the times.</param>
/// <param name="ValidFrom">The first day of the calendar, <c>yyyy-MM-dd</c>.</param>
/// <param name="ValidTo">The last day of the calendar, <c>yyyy-MM-dd</c>.</param>
/// <param name="Routes">The routes trips refer to by index.</param>
/// <param name="Stops">The stops with a position, referred to by index; stops without one are left out (reported).</param>
/// <param name="Services">The service calendars trips refer to by index.</param>
/// <param name="Patterns">What trips share: a route, a headsign and the stops in order.</param>
/// <param name="Profiles">
/// The seconds from each stop to the next (never negative): one number fewer than the stops of the patterns it is used with.
/// </param>
/// <param name="Trips">
/// The trips, <c>[pattern, profile, service, start]</c>: indexes into <paramref name="Patterns"/>,
/// <paramref name="Profiles"/> and <paramref name="Services"/>, and the time at the first stop.
/// </param>
/// <param name="Shapes">
/// The feed's own lines its patterns run along (ADR-0111), each once: whole hundred-thousandths of a degree, the first
/// point's longitude and latitude, then for every next point its difference from the one before. Absent when the feed
/// gives none that fits.
/// </param>
/// <param name="Credits">The feed's credits (ADR-0025).</param>
/// <param name="TimeKinds">
/// Which of a trip's times the feed does not give exactly (ADR-0116), each case once: one letter per stop, <c>g</c> given
/// by the feed, <c>a</c> given but marked approximate by the feed (<c>timepoint=0</c>), <c>i</c> not given, interpolated
/// by us between the times around it. Absent when every time is given; a file whose stops have no id is older and does
/// not say.
/// </param>
/// <param name="ProfileTimeKinds">
/// With <paramref name="TimeKinds"/>, one index into it per profile: trips with the same times but other kinds have
/// profiles of their own.
/// </param>
/// <param name="LeftOut">
/// Lines with trips the file does not have although the feed plans them (ADR-0116), so that a stop's board can say so;
/// absent when there are none.
/// </param>
public sealed record TransitFeedArtifact(
    int SchemaVersion,
    string Version,
    string Id,
    string Name,
    string SourceId,
    string TimeZone,
    string ValidFrom,
    string ValidTo,
    IReadOnlyList<TransitRoute> Routes,
    IReadOnlyList<TransitStop> Stops,
    IReadOnlyList<TransitService> Services,
    IReadOnlyList<TransitPattern> Patterns,
    IReadOnlyList<int[]> Profiles,
    IReadOnlyList<int[]> Trips,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<int[]>? Shapes = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? TimeKinds = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<int>? ProfileTimeKinds = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<TransitLeftOut>? LeftOut = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>A route (a line) as the feed names it.</summary>
/// <param name="Name">The short name the public knows ("33"), else the long name.</param>
/// <param name="Mode">"bus", "tram", "trolleybus", "metro", "rail", "ferry", "cable" or "other" (from GTFS <c>route_type</c>).</param>
/// <param name="Color">The feed's route colour as <c>#RRGGBB</c>, when it gives one.</param>
public sealed record TransitRoute(
    string Name,
    string Mode,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Color = null);

/// <summary>A stop with its position (WGS 84) as the feed gives it.</summary>
/// <param name="Id">The feed's own <c>stop_id</c>, which a link to the stop names (ADR-0116); absent in older files.</param>
/// <param name="Platform">The feed's <c>platform_code</c> ("2"), when it gives one: it tells poles of one name apart.</param>
public sealed record TransitStop(
    string Name,
    double Longitude,
    double Latitude,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Id = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Platform = null);

/// <summary>Trips of a line that the feed plans and the file does not have (ADR-0116).</summary>
/// <param name="Line">The line's name, as <see cref="TransitRoute.Name"/>; it may have no other trip in the file.</param>
/// <param name="Mode">As <see cref="TransitRoute.Mode"/>.</param>
/// <param name="Reason">
/// "headway": the feed only says how often they run (<c>frequencies.txt</c>); "times": their published times are missing,
/// go back or give an impossible speed.
/// </param>
/// <param name="Trips">How many.</param>
/// <param name="Stops">
/// Indexes into <see cref="TransitFeedArtifact.Stops"/>, ascending: the stops they leave from, and those only trips left
/// out serve, also where these end.
/// </param>
public sealed record TransitLeftOut(string Line, string Mode, string Reason, int Trips, IReadOnlyList<int> Stops);

/// <summary>
/// The dates a service runs: any date a calendar covers on its days (bit 0 Monday … bit 6 Sunday), plus the added dates,
/// minus the removed ones (GTFS <c>calendar_dates</c> types 1 and 2), all <c>yyyy-MM-dd</c>.
/// </summary>
public sealed record TransitService(
    IReadOnlyList<TimetableCalendar> Calendars,
    IReadOnlyList<string> Added,
    IReadOnlyList<string> Removed);

/// <summary>The route, headsign, stops and way that trips share.</summary>
/// <param name="Route">Index into <see cref="TransitFeedArtifact.Routes"/>.</param>
/// <param name="Headsign">Where the trips are bound, as the vehicle shows it; null when the feed gives none.</param>
/// <param name="Stops">Indexes into <see cref="TransitFeedArtifact.Stops"/>, in order (at least two).</param>
/// <param name="Shape">
/// Index into <see cref="TransitFeedArtifact.Shapes"/>: the line the operator publishes for these trips. Absent when
/// there is none: the way between the stops is then not known.
/// </param>
/// <param name="Along">
/// With <paramref name="Shape"/>, one number per stop: how many metres from the line's start the first stop is, then the
/// metres along the line from each stop to the next (never negative).
/// </param>
public sealed record TransitPattern(
    int Route,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Headsign,
    IReadOnlyList<int> Stops,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Shape = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<int>? Along = null);
