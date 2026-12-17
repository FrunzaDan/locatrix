using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Places;

/// <summary>
/// Everything the published datasets say about one place, in one small file:
/// <c>places/&lt;CC&gt;/&lt;level&gt;/&lt;id&gt;.json</c> (ADR-0037). Every value is copied from a published observations file;
/// ranks, percentiles and population bands are worked out by the pipeline from those values only. Credits come first, in
/// the shape of the other observation files (ADR-0025 amendment).
/// </summary>
/// <param name="SchemaVersion">The contract's version (<see cref="ContractVersion.Current"/>, ADR-0063).</param>
/// <param name="Id">The place's canonical id (ADR-0023), as in <c>entities.json</c>.</param>
/// <param name="Name">The place's name, as in <c>entities.json</c>.</param>
/// <param name="Level">The place's level.</param>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="ParentId">The place it lies in, one level up (a UAT's county); null for the country.</param>
/// <param name="Version"><c>yyyyMMdd-&lt;sha8&gt;</c> of the file's content without the version; unchanged content keeps it.</param>
/// <param name="Attribution">Every required attribution of the place's sources, each once, joined with " · ".</param>
/// <param name="Licence">The file's own licence; null: each source's and each dataset's licence applies (see <paramref name="Contents"/>).</param>
/// <param name="Sources">Each source of the datasets below once.</param>
/// <param name="Contents">One entry per dataset below, with its own licence and computed-value notes.</param>
/// <param name="Disclaimer">The data disclaimer the web app shows and writes into every download.</param>
/// <param name="Peers">The places this one is ranked among.</param>
/// <param name="Neighbours">Ids of the places at the same level that share a border with this one, sorted; empty when none or no boundaries.</param>
/// <param name="Datasets">Every dataset with at least one value for this place, in catalog order.</param>
/// <param name="Missing">Ids of the datasets published at this level that have no value for this place, in catalog order.</param>
public sealed record PlaceArtifact(
    int SchemaVersion,
    string Id,
    string Name,
    string Level,
    string CountryCode,
    string? ParentId,
    string Version,
    string Attribution,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LicenceRef? Licence,
    IReadOnlyList<CreditSource> Sources,
    IReadOnlyList<CreditContent> Contents,
    string Disclaimer,
    PlacePeers Peers,
    IReadOnlyList<string> Neighbours,
    IReadOnlyList<PlaceDataset> Datasets,
    IReadOnlyList<string> Missing);

/// <param name="Count">Number of places at the level in the country, this one included.</param>
/// <param name="Band">The population band this place falls in, for "rank among places of a similar size"; null when the level has no population indicator or the place no population.</param>
public sealed record PlacePeers(int Count, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PopulationBand? Band);

/// <summary>
/// One of five bands of equal size (quintiles) of the places at a level by their latest published population, so a
/// small place is ranked among places of a similar size. The bounds are population values of the places themselves.
/// </summary>
/// <param name="DatasetId">The population dataset.</param>
/// <param name="IndicatorId">The population indicator.</param>
/// <param name="Period">The period of the populations the bands are cut from.</param>
/// <param name="Index">The band, 1 (smallest places) to <paramref name="Of"/>.</param>
/// <param name="Of">The number of bands (5).</param>
/// <param name="From">The smallest population in the band.</param>
/// <param name="To">The largest population in the band.</param>
/// <param name="Count">Number of places in the band.</param>
public sealed record PopulationBand(string DatasetId, string IndicatorId, string Period, int Index, int Of, double From, double To, int Count);

/// <param name="Id">The dataset's id in the catalog.</param>
/// <param name="Version">The dataset's version the values were copied from.</param>
/// <param name="Periods">The periods this place has a value in for any of the dataset's indicators, ascending; every indicator's <c>values</c> line up with it.</param>
/// <param name="Indicators">The dataset's indicators with at least one value for this place, in catalog order.</param>
public sealed record PlaceDataset(string Id, string Version, IReadOnlyList<string> Periods, IReadOnlyList<PlaceIndicator> Indicators);

/// <param name="Id">The indicator's id in the catalog.</param>
/// <param name="Values">One value per period of the dataset entry; null where the indicator has none for this place.</param>
/// <param name="Flags">The source's status flag per period, lined up with <paramref name="Values"/>; left out when no value has one.</param>
/// <param name="Latest">The value in the place's latest period with a value, with its rank. A coverage gap there is still the latest value, without a rank (as the web app's place profile).</param>
public sealed record PlaceIndicator(
    string Id,
    IReadOnlyList<double?> Values,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string?>? Flags,
    PlaceLatest? Latest);

/// <summary>
/// The place's latest value of an indicator and where it sits among its peers in that period. Ranks follow the
/// indicator's direction (rank 1 = best; without a direction, the highest) and leave out values whose flag is a
/// coverage gap (ADR-0015, ADR-0027), as the web app's ranks do.
/// </summary>
/// <param name="Period">The place's latest period with a value.</param>
/// <param name="Value">The value in that period.</param>
/// <param name="Flag">Its source status flag; null when none.</param>
/// <param name="Rank">Position among the peers with a value in that period, 1 = best or highest; ties share the better rank. Null when the value is a coverage gap.</param>
/// <param name="Of">Number of peers with a value in that period (coverage gaps left out).</param>
/// <param name="Percentile">Share of the other peers strictly worse (or lower) than this place, 0–100, one decimal: (of − rank − tied) ÷ (of − 1) × 100, so peers with the same value count as neither; null when fewer than two peers or no rank.</param>
/// <param name="Tied">Number of other peers with the same value in that period; null when none or no rank.</param>
/// <param name="BandRank">Rank among the peers in the same population band, as <paramref name="Rank"/>; null without a band.</param>
/// <param name="BandOf">Number of peers in the band with a value in that period; null without a band.</param>
/// <param name="CountryValue">The country's value in that period, when published.</param>
/// <param name="CountryFlag">The country value's source status flag; null when none.</param>
/// <param name="Average">Mean of the peers' values in that period (coverage gaps left out): the reference of a total.</param>
public sealed record PlaceLatest(
    string Period,
    double Value,
    string? Flag,
    int? Rank,
    int Of,
    double? Percentile,
    int? Tied,
    int? BandRank,
    int? BandOf,
    double? CountryValue,
    string? CountryFlag,
    double? Average);

/// <summary>Where a country's place files are (ADR-0037): <c>&lt;Path&gt;/&lt;level&gt;/&lt;id&gt;.json</c>.</summary>
/// <param name="Path">The folder, relative to the catalog (<c>places/RO</c>).</param>
/// <param name="Levels">The levels with a file for every place.</param>
public sealed record PlaceFiles(string Path, IReadOnlyList<string> Levels);
