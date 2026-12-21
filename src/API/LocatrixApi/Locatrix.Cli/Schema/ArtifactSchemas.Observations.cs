using System.Text.Json.Nodes;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.Cli.Schema;

/// <summary>The observation and item files, written by hand by the publisher: leading members, the credits as top-level members, then the data.</summary>
public static partial class ArtifactSchemas
{
    private static JsonObject ObservationsFile(SchemaBuilder b) => b.Ref(nameof(ObservationsFile), () => WithCredits(b,
        "A dataset's observations in one file.",
        [("schemaVersion", SchemaVersion(b), true), ("datasetId", DatasetId(), true), ("version", Version(b), true)],
        Series(b)));

    private static JsonObject Manifest(SchemaBuilder b) => b.Ref(nameof(ObservationsManifest), () => WithCredits(b,
        "The observations file of a dataset published per year: no values, the list of its yearly files instead.",
        [("schemaVersion", SchemaVersion(b), true), ("datasetId", DatasetId(), true), ("version", Version(b), true)],
        [
            ("columns", Columns(b), true),
            ("parts", new JsonObject { ["type"] = "array", ["items"] = b.Ref(typeof(ObservationPart)) }, true),
            ("coverage", new JsonObject
            {
                ["description"] = "Indicator id → level → the sorted periods with at least one value, so a view loads only the years it shows.",
                ["type"] = "object",
                ["additionalProperties"] = new JsonObject
                {
                    ["type"] = "object",
                    ["propertyNames"] = GeoLevel(b),
                    ["additionalProperties"] = new JsonObject { ["type"] = "array", ["items"] = Period(b) },
                },
            }, true),
            ("earlier", new JsonObject
            {
                ["description"] = "Indicator id → year → the sorted ids of the places whose last row is in that year, before the indicator's last year. Indicators with none are left out.",
                ["type"] = "object",
                ["additionalProperties"] = new JsonObject
                {
                    ["type"] = "object",
                    ["propertyNames"] = Year(b),
                    ["additionalProperties"] = new JsonObject { ["type"] = "array", ["items"] = new JsonObject { ["type"] = "string" } },
                },
            }, true),
        ]));

    private static JsonObject YearPart(SchemaBuilder b) => b.Ref("ObservationsYearPart", () => WithCredits(b,
        "One year's values of a dataset published per year; every period starts with `year`.",
        [("schemaVersion", SchemaVersion(b), true), ("datasetId", DatasetId(), true), ("year", Year(b), true)],
        Series(b)));

    private static JsonObject ItemsDocument(SchemaBuilder b) => b.Ref("ItemsArtifact", () => WithCredits(b,
        "A dataset's records behind its counts.",
        [("schemaVersion", SchemaVersion(b), true), ("datasetId", DatasetId(), true), ("version", Version(b), true)],
        [("entries", new JsonObject { ["type"] = "array", ["items"] = b.Ref(typeof(ItemEntry)) }, true)]));

    private static JsonObject DatasetId() => new() { ["description"] = "The dataset's id in the catalog.", ["type"] = "string" };

    private static JsonObject Columns(SchemaBuilder b) => b.Ref("ObservationColumns", () =>
    {
        JsonObject Tuple(params string[] names) => new()
        {
            ["type"] = "array",
            ["prefixItems"] = new JsonArray([.. names.Select(n => (JsonNode?)new JsonObject { ["const"] = n })]),
            ["items"] = false,
            ["minItems"] = names.Length,
        };

        return new JsonObject
        {
            ["description"] = "The columns of the values as rows, the order the app and its downloads use. The fifth, `flag`, is there only when some value of some year carries a source status flag (ADR-0009, 2026-12-02 amendment).",
            ["anyOf"] = new JsonArray(Tuple("indicator", "geo", "period", "value"), Tuple("indicator", "geo", "period", "value", "flag")),
        };
    });

    /// <summary>The data members of a file with values, in the order <c>ObservationLayout</c> writes them.</summary>
    private static (string, JsonNode, bool)[] Series(SchemaBuilder b)
    {
        JsonObject Index(string of) => new() { ["description"] = $"Index into the file's `{of}`.", ["type"] = "integer", ["minimum"] = 0 };
        JsonObject Ids(string description, JsonObject item) => new() { ["description"] = description, ["type"] = "array", ["items"] = item };
        JsonObject Text() => new() { ["type"] = "string" };
        return
        [
            ("indicators", Ids("The ids of the indicators with a value in this file, sorted.", Text()), true),
            ("places", Ids("The ids of the places with a value in this file, sorted.", Text()), true),
            ("periods", Ids("The periods with a value in this file, sorted.", Period(b)), true),
            ("flags", Ids("The source status codes in this file, sorted; left out when no value has one. Their meaning is in the catalog's `flags`.", Text()), false),
            ("series", new JsonObject
            {
                ["description"] = "One series per indicator and period with a value, by indicator, then period.",
                ["type"] = "array",
                ["items"] = b.Ref("ObservationSeries", () => Closed(
                    "The values of one indicator in one period.",
                    ("indicator", Index("indicators"), true),
                    ("period", Index("periods"), true),
                    ("places", new JsonObject
                    {
                        ["description"] = "Which place each value is of, as the distance in the file's `places` from the place before (the first from 0). Written when under half the places have a value; without it `values` lines up with all of `places`.",
                        ["type"] = "array",
                        ["items"] = new JsonObject { ["type"] = "integer", ["minimum"] = 0 },
                    }, false),
                    ("values", new JsonObject
                    {
                        ["description"] = "The values; null where a place has none (never zero).",
                        ["type"] = "array",
                        ["items"] = new JsonObject { ["type"] = new JsonArray("number", "null") },
                    }, true),
                    ("flags", new JsonObject
                    {
                        ["description"] = "Indexes into the file's `flags`: one number when every value of the series has that flag, else a list lined up with `values`, null for none. Left out when no value has a flag.",
                        ["anyOf"] = new JsonArray(
                            new JsonObject { ["type"] = "integer", ["minimum"] = 0 },
                            new JsonObject { ["type"] = "array", ["items"] = new JsonObject { ["type"] = new JsonArray("integer", "null"), ["minimum"] = 0 } }),
                    }, false))),
            }, true),
        ];
    }
}
