using System.Text.Json.Nodes;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.Cli.Schema;

/// <summary>The place files, what they share, the place codes and the dates of the source checks: documents and rules.</summary>
public static partial class ArtifactSchemas
{
    public const string GeoCodesFile = "geo-codes.schema.json";
    public const string BuildFreshnessFile = "build-freshness.schema.json";
    public const string Place = "place.schema.json";
    public const string PlaceContentsFile = "place-contents.schema.json";

    /// <summary>The other documents, then these.</summary>
    private static List<ArtifactSchema> WithPlaceDocuments(DocComments docs, List<ArtifactSchema> others) =>
    [
        .. others,
        Document(GeoCodesFile, "Locatrix place codes (geo/<CC>/codes.json)",
            "The codes of a country's places in other registers (ADR-0063), after the register's credits; the places are in entities.json. Nulls left out.",
            omitsNull: true, docs, b => b.Ref(typeof(GeoCodesArtifact))),
        Document(BuildFreshnessFile, "Locatrix source checks (build-freshness.json)",
            "When each build step's sources were last checked for changes (ADR-0034), from the build report of the same build; a step never checked is not listed. Written compact.",
            omitsNull: true, docs, b => b.Ref(typeof(BuildFreshness))),
        Document(Place, "Locatrix place (places/<CC>/<level>/<id>.json)",
            "Everything the published datasets say about one place: each indicator's series and its latest rank, after the credits (ADR-0037). The credits entries of its datasets are in the file `contentsPath` names (place-contents). Nulls left out except in value lists and the latest value's fields.",
            omitsNull: true, docs, b => b.Ref(typeof(PlaceArtifact))),
        Document(PlaceContentsFile, "Locatrix place contents (places/<CC>/contents.json)",
            "The credits entry of every dataset in a country's place files, once: a place's own list is the entries of its datasets (same id and version), with the computed-value notes of its indicators at its level (ADR-0037, ADR-0025). Nulls left out.",
            omitsNull: true, docs, b => b.Ref(typeof(PlaceContents))),
    ];

    private static Dictionary<(Type Type, string Property), Func<SchemaBuilder, JsonNode, JsonNode>> WithPlaceRules(
        Dictionary<(Type Type, string Property), Func<SchemaBuilder, JsonNode, JsonNode>> rules)
    {
        rules[(typeof(GeoCodesArtifact), nameof(GeoCodesArtifact.SchemaVersion))] = Value(SchemaVersion);
        rules[(typeof(PlaceArtifact), nameof(PlaceArtifact.SchemaVersion))] = Value(SchemaVersion);
        rules[(typeof(PlaceContents), nameof(PlaceContents.SchemaVersion))] = Value(SchemaVersion);
        rules[(typeof(BuildFreshness), nameof(BuildFreshness.SchemaVersion))] = Value(SchemaVersion);
        rules[(typeof(PlaceFiles), nameof(PlaceFiles.Levels))] = Items(GeoLevel);
        rules[(typeof(PlaceContent), nameof(PlaceContent.Type))] = Value(CreditContentType);
        rules[(typeof(PlaceContent), nameof(PlaceContent.Version))] = Value(Version);
        rules[(typeof(PlaceContentNote), nameof(PlaceContentNote.Level))] = Value(GeoLevel);
        rules[(typeof(PlaceArtifact), nameof(PlaceArtifact.Level))] = Value(GeoLevel);
        rules[(typeof(PlaceArtifact), nameof(PlaceArtifact.Version))] = Value(Version);
        rules[(typeof(PlaceDataset), nameof(PlaceDataset.Version))] = Value(Version);
        rules[(typeof(PlaceDataset), nameof(PlaceDataset.Periods))] = Items(Period);
        rules[(typeof(PlaceLatest), nameof(PlaceLatest.Period))] = Value(Period);
        rules[(typeof(PlaceIndicator), nameof(PlaceIndicator.Flags))] = (_, s) => { s["items"] = new JsonObject { ["type"] = new JsonArray("string", "null") }; return s; };
        rules[(typeof(PopulationBand), nameof(PopulationBand.Period))] = Value(Period);
        rules[(typeof(GeoPlace), nameof(GeoPlace.Level))] = Value(GeoLevel);
        return rules;
    }
}
