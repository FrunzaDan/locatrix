using System.Text.Json.Serialization;

namespace Locatrix.Domain.Catalog;

/// <summary>
/// The credits a published observations file (single file, manifest and every yearly part), an overlay GeoJSON, a
/// boundary GeoJSON and <c>entities.json</c> carry as top-level members, before the data (ADR-0025, 2026-12-04
/// amendments; ADR-0009 note): the same members, shape and
/// English wording as the web app's JSON downloads (<c>jsonCredits</c> in <c>core/data/download-credits.ts</c>). Optional for
/// readers: files published before them have none, and readers ignore members they do not know (RFC 7946 §6.1 foreign
/// members in GeoJSON). Written in English, the catalog's language; the web app localises a download (ADR-0029).
/// </summary>
/// <param name="Attribution">Every required attribution of the sources, each once, joined with " · ".</param>
/// <param name="Licence">The artifact's own licence (ODbL for OpenStreetMap data, ADR-0018); null when each source's applies.</param>
/// <param name="Sources">Each source once, in the order the artifact names them.</param>
/// <param name="Contents">What the file holds (one entry: the dataset or the layer), with the values the pipeline computed.</param>
/// <param name="Disclaimer">The data disclaimer the web app shows under the sources and writes into every download.</param>
public sealed record ArtifactCredits(
    string Attribution,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LicenceRef? Licence,
    IReadOnlyList<CreditSource> Sources,
    IReadOnlyList<CreditContent> Contents,
    string Disclaimer);

/// <summary>A licence named in credits: id, name and the address of its text (commercial use only on a source's).</summary>
public sealed record LicenceRef(string Id, string Name, string Url);

/// <summary>One source of the data, with the attribution its licence requires and the licence itself.</summary>
public sealed record CreditSource(string Id, string Name, string Publisher, string Url, string Attribution, Licence Licence);

/// <param name="Type">
/// What the entry is: <c>dataset</c>, <c>overlay</c> or <c>boundaries</c> (the download's <c>CreditPart.kind</c>; a
/// boundary entry's id is the level), or <c>geography</c> (<c>entities.json</c>; its id is the country code).
/// </param>
/// <param name="Licence">Its own licence; null when each source's licence applies.</param>
/// <param name="Sources">The ids of its sources (details in <see cref="ArtifactCredits.Sources"/>).</param>
/// <param name="Computed">Plain-words notes on the values the pipeline computed (formulas, sums of smaller areas); null when none.</param>
public sealed record CreditContent(
    string Type,
    string Id,
    string Title,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LicenceRef? Licence,
    IReadOnlyList<string> Sources,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Computed);
