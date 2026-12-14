using System.Text.Json.Nodes;
using Locatrix.Domain.Build;

namespace Locatrix.Cli.Schema;

/// <summary>The Gaps series files (wave F3, plan question 4): their schema documents and rules.</summary>
public static partial class ArtifactSchemas
{
    public const string GapsSeriesIndexFile = "gaps-series-index.schema.json";
    public const string GapsSeriesSchemaFile = "gaps-series.schema.json";

    /// <summary>The other documents, then the Gaps series' two.</summary>
    private static List<ArtifactSchema> WithGapsDocuments(DocComments docs, List<ArtifactSchema> others) =>
    [
        .. others,
        Document(GapsSeriesIndexFile, "Locatrix Gaps series index (gaps/<CC>/index.json)",
            "Which datasets published per year have their Gaps measures over time published, one file per dataset and level, with the dataset version each was computed from and a hash of its bytes (wave F3). A reader uses a file only for the same dataset version; absent means none (ADR-0070). Nulls left out.",
            omitsNull: true, docs, b => b.Ref(typeof(GapsSeriesIndex))),
        Document(GapsSeriesSchemaFile, "Locatrix Gaps series (gaps/<CC>/<level>/<dataset id>.json)",
            "For every ranked indicator of a dataset published per year and every period it has at a level: the places counted, mean, standard deviation, Gini, the bottom and top fifths and the values below 0, coverage gaps left out (ADR-0027), computed as the web app's Gaps tab computes them. Places, each counted once; never a verdict. Nulls left out.",
            omitsNull: true, docs, b => b.Ref(typeof(GapsSeriesArtifact))),
    ];

    private static Dictionary<(Type Type, string Property), Func<SchemaBuilder, JsonNode, JsonNode>> WithGapsRules(
        Dictionary<(Type Type, string Property), Func<SchemaBuilder, JsonNode, JsonNode>> rules)
    {
        rules[(typeof(GapsSeriesIndex), nameof(GapsSeriesIndex.SchemaVersion))] = Value(SchemaVersion);
        rules[(typeof(GapsSeriesFile), nameof(GapsSeriesFile.Level))] = Value(GeoLevel);
        rules[(typeof(GapsSeriesFile), nameof(GapsSeriesFile.DatasetVersion))] = Value(Version);
        rules[(typeof(GapsSeriesArtifact), nameof(GapsSeriesArtifact.SchemaVersion))] = Value(SchemaVersion);
        rules[(typeof(GapsSeriesArtifact), nameof(GapsSeriesArtifact.Level))] = Value(GeoLevel);
        rules[(typeof(GapsSeriesArtifact), nameof(GapsSeriesArtifact.DatasetVersion))] = Value(Version);
        rules[(typeof(GapsPeriod), nameof(GapsPeriod.Period))] = Value(Period);
        return rules;
    }
}
