using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Representation;

/// <summary>
/// <c>representation/&lt;CC&gt;.json</c> (ADR-0048): the members of a country's chamber of deputies per legislature and
/// constituency, as the chamber's own site publishes them, with the official counters. Names are the members' official
/// names, nothing else about a person: no birth date or age, address, photo, CV, declaration or sanction, and no score,
/// rank or "most active". A record of who represents a place, not a measure of anyone.
/// </summary>
/// <param name="Version">
/// <c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.
/// </param>
/// <param name="CountryCode">The country the file belongs to.</param>
/// <param name="ReadOn">The date the chamber's pages were read, <c>yyyy-MM-dd</c>; unchanged content keeps the date of its first reading.</param>
/// <param name="Legislatures">Newest first.</param>
/// <param name="Credits">The chamber's credit (ADR-0025): source, licence note and the disclaimer.</param>
public sealed record RepresentationArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    string ReadOn,
    IReadOnlyList<Legislature> Legislatures,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One legislature of one chamber.</summary>
/// <param name="Id">The year of the election that formed it, as the chamber names it ("2024").</param>
/// <param name="Chamber">Which chamber: <c>deputies</c> or <c>senate</c>.</param>
/// <param name="Start">The year the legislature began, as the chamber's page states it.</param>
/// <param name="End">The year it ended; null for the sitting one.</param>
/// <param name="Constituencies">In the chamber's order.</param>
public sealed record Legislature(
    string Id,
    string Chamber,
    string Start,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? End,
    IReadOnlyList<Constituency> Constituencies);

/// <summary>An electoral constituency of a legislature.</summary>
/// <param name="Number">The constituency's number as the chamber shows it ("nr.13").</param>
/// <param name="Name">Its name as the chamber writes it.</param>
/// <param name="PlaceId">
/// The id of the place it is (a county), matched by name against the country's geography; null for a constituency that
/// is no place of the geography (the diaspora).
/// </param>
/// <param name="Members">The members elected, in the chamber's order; a member who left keeps the place.</param>
public sealed record Constituency(
    int Number,
    string Name,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? PlaceId,
    IReadOnlyList<RepresentationMember> Members);

/// <summary>One member of the chamber.</summary>
/// <param name="Name">The official name as the chamber lists it.</param>
/// <param name="PartyAtElection">The party the member was elected for, as the chamber writes it.</param>
/// <param name="PartyNow">The party now (or at the end of the mandate) when it differs from the election's; null when unchanged.</param>
/// <param name="Group">The parliamentary group now (or at the end of the mandate); null where the chamber's member page was not read.</param>
/// <param name="Url">The member's official page on the chamber's site.</param>
/// <param name="Counters">The chamber's official counters; null where the member page was not read.</param>
public sealed record RepresentationMember(
    string Name,
    string PartyAtElection,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? PartyNow,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Group,
    string Url,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] MemberCounters? Counters);

/// <summary>
/// "Parliamentary activity in figures" as the member's page states it. A counter the page does not state is null. They
/// count what was recorded, not what a member did for a place or how well.
/// </summary>
/// <param name="Speeches">Agenda points at which the member spoke ("luări de cuvânt: la N puncte de sumar").</param>
/// <param name="BillsInitiated">Legislative proposals initiated.</param>
/// <param name="BillsPromulgated">Of those, the ones promulgated as laws.</param>
/// <param name="Questions">Questions and interpellations.</param>
/// <param name="Motions">Motions.</param>
public sealed record MemberCounters(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Speeches,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? BillsInitiated,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? BillsPromulgated,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Questions,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Motions);
