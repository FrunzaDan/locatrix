using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Timetables;

/// <summary>
/// <c>timetables/&lt;CC&gt;.json</c> (ADR-0051): a country's scheduled passenger trains as the operators' published
/// timetables give them: the stations with the position the <c>ro-rail-stations</c> overlay uses, and per train its
/// operator, number, category, calendar and ordered passenger stops with their times. What the timetable plans, never
/// where a train is: no delay, no live position. No personal data exists in it.
/// </summary>
/// <param name="Version">
/// <c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.
/// </param>
/// <param name="CountryCode">The country the file belongs to.</param>
/// <param name="Period">The timetable year as the publisher names it ("2026-2027").</param>
/// <param name="ValidFrom">The first day the timetable is valid, <c>yyyy-MM-dd</c>.</param>
/// <param name="ValidTo">The last day it is valid, <c>yyyy-MM-dd</c>.</param>
/// <param name="TimeZone">The IANA time zone the times are in ("Europe/Bucharest").</param>
/// <param name="Operators">Each operator whose timetable was read, with the package and licence it is published under.</param>
/// <param name="Stations">Every station a published train stops at, by code.</param>
/// <param name="Trains">The trains, by operator and number.</param>
/// <param name="Credits">The sources' credits (ADR-0025): the timetables under each licence and the station positions.</param>
public sealed record TimetableArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    string Period,
    string ValidFrom,
    string ValidTo,
    string TimeZone,
    IReadOnlyList<TimetableOperator> Operators,
    IReadOnlyList<TimetableStation> Stations,
    IReadOnlyList<TimetableTrain> Trains,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>A railway operator whose timetable is in the file.</summary>
/// <param name="Name">The operator as the publisher names its package ("Softrans S.R.L.").</param>
/// <param name="SourceId">The source registry id of its package's licence (in <see cref="TimetableArtifact.Credits"/>).</param>
/// <param name="Url">The timetable file read.</param>
/// <param name="Trains">How many of its trains the file holds.</param>
public sealed record TimetableOperator(string Name, string SourceId, string Url, int Trains);

/// <summary>A station or halt.</summary>
/// <param name="Code">The timetable's station code.</param>
/// <param name="Name">Its name as the timetables write it, with comma-below letters.</param>
/// <param name="PlaceId">The municipality (UAT) it lies in, found by Locatrix; null without a position or abroad.</param>
/// <param name="Longitude">Its position (WGS 84) from the station positions source; null when that source has none.</param>
/// <param name="Latitude">See <paramref name="Longitude"/>.</param>
/// <param name="PositionSuspect">
/// True when the position may be wrong: the station lies 500 m or more from it by the timetable's metres on both sides and the
/// railway in OpenStreetMap (the build report's <c>timetables.position-off</c>, with the distances; ADR-0110), or it ends a
/// stretch whose two positions are farther apart in a straight line than along the railway (<c>rail.position-suspect</c>).
/// The position is still the source's; the trains' tracks (<see cref="TimetableTracks"/>) stop at the right place.
/// </param>
public sealed record TimetableStation(
    string Code,
    string Name,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? PlaceId,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Longitude,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Latitude,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? PositionSuspect = null);

/// <summary>One train of the timetable.</summary>
/// <param name="Operator">The operator's name (<see cref="TimetableOperator.Name"/>).</param>
/// <param name="Number">The train's number ("1644").</param>
/// <param name="Category">Its category as the timetable writes it ("IR-N", "R").</param>
/// <param name="Calendars">The days it runs: it runs on a date that any entry covers.</param>
/// <param name="Stops">
/// Its passenger stops in order (a station it calls at twice appears twice). Times count seconds from midnight of the
/// day the train starts; a train past midnight keeps counting (01:00 the next day is 90,000).
/// </param>
/// <param name="Passes">
/// The timing points it goes through where nobody boards or alights, in order, with their planned times; absent when it
/// has none or their times cannot be read in order (an additive optional member, ADR-0070).
/// </param>
public sealed record TimetableTrain(
    string Operator,
    string Number,
    string Category,
    IReadOnlyList<TimetableCalendar> Calendars,
    IReadOnlyList<TimetableStop> Stops,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<TimetablePass>? Passes = null);

/// <summary>
/// A timing point a train goes through between two of its stops: written as
/// <c>[index of the stop before, station code, arrival, departure]</c>, the departure only where the train waits.
/// </summary>
/// <param name="After">The index in <see cref="TimetableTrain.Stops"/> of the stop before it.</param>
/// <param name="Station">The timetable's code of the point; it need not be one of <see cref="TimetableArtifact.Stations"/>.</param>
/// <param name="Arrival">Seconds after midnight of the train's first day when it gets there.</param>
/// <param name="Departure">When it leaves, if it waits there; null when it goes through.</param>
[JsonConverter(typeof(TimetablePassConverter))]
public readonly record struct TimetablePass(int After, string Station, int Arrival, int? Departure);

/// <summary>A calendar entry as the timetable gives it.</summary>
/// <param name="From">First date it covers, <c>yyyy-MM-dd</c>.</param>
/// <param name="To">Last date it covers, <c>yyyy-MM-dd</c>.</param>
/// <param name="Days">
/// The timetable's day pattern: bit 0 Monday … bit 6 Sunday (read from the timetables' own single-date entries); the
/// higher bits are not documented and not read.
/// </param>
public sealed record TimetableCalendar(string From, string To, int Days);

/// <summary>A passenger stop of a train.</summary>
/// <param name="Station">The station's code (<see cref="TimetableStation.Code"/>).</param>
/// <param name="Arrival">Seconds after midnight of the train's first day when it arrives; null at its first stop.</param>
/// <param name="Departure">The same for its departure; null at its last stop.</param>
public sealed record TimetableStop(
    string Station,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Arrival,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Departure);
