using System.Text.Json.Serialization;

namespace Locatrix.Domain.Items;

/// <summary>
/// One record a count was made of (ADR-0083): a museum of the museum guide, a school mapped in OpenStreetMap, an
/// investment objective. Published in <c>datasets/&lt;id&gt;/items.json</c> so a count can say which ones it counted.
/// Only what the source publishes, as it writes it. Names are those of institutions, establishments, companies,
/// projects or monuments, never a person's (owner, 2026-12-11): a record whose name is a person's has no name.
/// </summary>
/// <param name="Name">The record's name as the source writes it; null when the source gives none or it is a person's.</param>
/// <param name="Fields">
/// More of the record, by field id (<see cref="ItemFields"/>): its type, address, date and so on, as the source writes
/// them. Null when there are none.
/// </param>
/// <param name="Url">A link to the record at its source (an OpenStreetMap element, a Wikidata item); null when none.</param>
/// <param name="Ref">The source's own identifier or code of the record; null when it has none.</param>
/// <param name="Weight">
/// How much the record adds to the count, when that is not 1: the rooms of an establishment counted in rooms, a
/// station's train calls. Null means 1.
/// </param>
public sealed record CountedItem(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Name,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, string>? Fields = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Url = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Ref = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Weight = null);

/// <summary>
/// The records one published value counts: an indicator's value for one place in one period equals the sum of its
/// items' weights (each 1 unless given), checked before the file is published (ADR-0083).
/// </summary>
/// <param name="Indicator">The indicator's id in the dataset.</param>
/// <param name="Place">The place's canonical id: the level the dataset counts at (a UAT); higher levels are sums of it.</param>
/// <param name="Period">The period of the value.</param>
/// <param name="Items">The records, in the source's order.</param>
public sealed record ItemEntry(string Indicator, string Place, string Period, IReadOnlyList<CountedItem> Items);

/// <summary>
/// Where a dataset's records are published (ADR-0083): the catalog entry's <c>items</c>, absent when the dataset has
/// none (a count whose source publishes only the number). The records are split into one file per indicator and part,
/// so a click loads only what one place needs: a part is the parent of the finest places with records (a town's
/// county) or, for records given at a coarser level, that place itself.
/// </summary>
/// <param name="Path">The folder, relative to the catalog: <c>datasets/&lt;id&gt;/items/</c>; a part's file is
/// <c>&lt;Path&gt;&lt;indicator&gt;.&lt;part&gt;.json</c>.</param>
/// <param name="Indicators">The indicators whose values the records make up, in the dataset's order.</param>
/// <param name="Count">How many records the files hold in all.</param>
/// <param name="Parts">For each indicator, the ids of the parts it has a file for, sorted.</param>
public sealed record DatasetItems(string Path, IReadOnlyList<string> Indicators, int Count, IReadOnlyDictionary<string, IReadOnlyList<string>> Parts);

/// <summary>
/// The ids of a record's fields (<see cref="CountedItem.Fields"/>). A closed list, so the web app names each field in
/// every language; a builder that needs another adds it here and to the web app's labels (`shared/items/item-fields.ts`).
/// </summary>
public static class ItemFields
{
    /// <summary>What the record is, in the source's words ("Artă religioasă", "amenity=school", "Biserică").</summary>
    public const string Kind = "kind";

    /// <summary>The address as the source writes it.</summary>
    public const string Address = "address";

    /// <summary>The locality (village, town) within the place, when the source names it apart from the address.</summary>
    public const string Locality = "locality";

    /// <summary>A date or a date and time, ISO 8601 ("2024-03-05", "2024-03-05T14:02:11Z").</summary>
    public const string Date = "date";

    /// <summary>An earthquake's magnitude, as published.</summary>
    public const string Magnitude = "magnitude";

    /// <summary>A depth in kilometres, as published.</summary>
    public const string DepthKm = "depthKm";

    /// <summary>The body the record belongs to or reports to (a museum's "subordonare", a network's operator).</summary>
    public const string Operator = "operator";

    /// <summary>A religious denomination, as the source writes it.</summary>
    public const string Denomination = "denomination";

    /// <summary>A programme or call a project belongs to.</summary>
    public const string Programme = "programme";

    /// <summary>The record's status in the source ("contracted", "radiată").</summary>
    public const string Status = "status";

    /// <summary>An amount of money in lei, as published (a plain number, decimal point).</summary>
    public const string AmountLei = "amountLei";

    /// <summary>A classification, category or star rating, as the source writes it.</summary>
    public const string Category = "category";

    /// <summary>A capacity (rooms, places, beds), as published.</summary>
    public const string Capacity = "capacity";

    /// <summary>The record's own website (not the source's page about it, which is <see cref="CountedItem.Url"/>).</summary>
    public const string Website = "website";

    /// <summary>A period of time ("1990–2017", "2014-2020").</summary>
    public const string Period = "period";

    /// <summary>A length in kilometres or metres, as published with its unit.</summary>
    public const string Length = "length";

    /// <summary>Every field id, in the order the web app shows them.</summary>
    public static readonly IReadOnlyList<string> All =
    [
        Kind, Category, Address, Locality, Operator, Denomination, Programme, Status, Date, Period, Magnitude, DepthKm,
        AmountLei, Capacity, Length, Website,
    ];
}
