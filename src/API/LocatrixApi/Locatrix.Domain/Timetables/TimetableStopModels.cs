using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Timetables;

/// <summary>
/// <c>timetable-stops/&lt;CC&gt;.json</c>: which places hold a stop of the published timetables, so the web app offers
/// "Show departures" only where a stop exists. Read from the published files, never from a source: the rail stations of
/// <c>timetables/&lt;CC&gt;.json</c> (ADR-0051) by the place the timetable gives them, the stops of every city transit feed
/// of <c>transit/&lt;CC&gt;/</c> (ADR-0074) by the lowest-level place their position lies in. A place at a higher level
/// holds a stop when any place below it does. Places without a stop are not listed; stops in no place (abroad, at sea)
/// are counted in the build report, never spread.
/// </summary>
/// <param name="Version">
/// <c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.
/// </param>
/// <param name="CountryCode">The country the file belongs to.</param>
/// <param name="Timetable">The version of the rail timetable read; absent when none is published.</param>
/// <param name="Transit">The version of the city transit index read; absent when none is published.</param>
/// <param name="Levels">Every level of the country, from the lowest, with its places that hold a stop.</param>
/// <param name="Credits">The credits (ADR-0025) of the files read: the timetable's and the transit index's sources.</param>
public sealed record TimetableStopsArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Timetable,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Transit,
    IReadOnlyList<TimetableStopLevel> Levels,
    ArtifactCredits Credits)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One level's places that hold a stop, sorted by id.</summary>
/// <param name="Level">The level id ("lau", "county").</param>
public sealed record TimetableStopLevel(string Level, IReadOnlyList<TimetableStopPlace> Places);

/// <summary>A place with at least one stop.</summary>
/// <param name="Id">The place's id.</param>
/// <param name="Rail">How many stations of the rail timetable lie in it (0 when none).</param>
/// <param name="Transit">How many stops of the city transit feeds lie in it (0 when none); a stop two feeds share counts twice.</param>
public sealed record TimetableStopPlace(string Id, int Rail, int Transit);
