using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Timetables;

/// <summary>
/// <c>timetables/&lt;CC&gt;.tracks.json</c> (ADR-0110): the railway track between every two consecutive stops of the trains of
/// <c>timetables/&lt;CC&gt;.json</c>, so a scheduled train can be drawn along it. The lines come from OpenStreetMap, so the file
/// is under the ODbL, apart from the timetable's (ADR-0018). Which way a train goes is the timetable's own: the timing points
/// it passes and the metres of railway between them. A leg whose track could not be found, or whose length does not agree with
/// the timetable, is absent (the build report lists it), never drawn as a guess.
/// </summary>
/// <param name="Version">
/// <c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.
/// </param>
/// <param name="CountryCode">The country the file belongs to.</param>
/// <param name="Timetable">The version of the <c>timetables/&lt;CC&gt;.json</c> the legs were made for.</param>
/// <param name="Legs">The legs, by their two stations; of several ways between the same two, the usual one first.</param>
/// <param name="Credits">The credits (ADR-0025) with the file's own licence, the ODbL.</param>
public sealed record TimetableTracks(
    int SchemaVersion,
    string Version,
    string CountryCode,
    string Timetable,
    IReadOnlyList<TimetableLeg> Legs,
    ArtifactCredits Credits)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>
/// The track between two consecutive passenger stops, stored once for both directions, from the station whose code sorts first.
/// </summary>
/// <param name="From">The code of the station it starts at; before <paramref name="To"/> in ordinal order.</param>
/// <param name="To">The code of the station it ends at.</param>
/// <param name="Metres">The metres of railway between them as the timetable gives them.</param>
/// <param name="Line">
/// The track as [longitude, latitude] points with 5 decimals, from the place on the track nearest the first station to the
/// one nearest the second. Legs on the same track share its points.
/// </param>
/// <param name="Trains">
/// The trains that take this way, as <c>operator|number</c>, when it is not the usual one between the two stations; absent on
/// the usual one, which every other train takes.
/// </param>
/// <param name="Via">
/// The timing points on the way with their place on the line, in order; absent when there are none (an additive optional
/// member, ADR-0070).
/// </param>
public sealed record TimetableLeg(
    string From,
    string To,
    int Metres,
    IReadOnlyList<double[]> Line,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Trains = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<TimetableVia>? Via = null);

/// <summary>A timing point on a leg: written as <c>[station code, metres]</c>.</summary>
/// <param name="Station">The timetable's code of the point.</param>
/// <param name="Metres">
/// The metres from the leg's start along <see cref="TimetableLeg.Line"/>: where the station positions put it, or, where they
/// have none or disagree with the timetable, at the share of the leg the timetable's metres give.
/// </param>
[JsonConverter(typeof(TimetableViaConverter))]
public readonly record struct TimetableVia(string Station, int Metres);
