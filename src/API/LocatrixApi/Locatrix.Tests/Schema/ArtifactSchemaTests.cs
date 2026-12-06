using System.Text.Json;
using Locatrix.Cli.Schema;

namespace Locatrix.Tests.Schema;

/// <summary>The committed JSON Schemas in <c>schema/</c> are what <c>locatrix schema</c> writes from the domain (ADR-0033).</summary>
public class ArtifactSchemaTests
{
    [Fact]
    public void Committed_schemas_are_what_the_schema_command_writes()
    {
        var differences = SchemaCommand.Differences(RepoPaths.Schemas, ArtifactSchemas.Build());

        Assert.True(differences.Count == 0,
            $"The committed artifact schemas differ from Locatrix.Domain ({string.Join("; ", differences)}). " +
            $"Run `{ArtifactSchemas.Command}` from the repository root, then `npm run schema:types` in src/UI.");
    }

    [Fact]
    public void Every_schema_uses_only_keywords_the_validator_checks()
    {
        foreach (var schema in ArtifactSchemas.Build())
        {
            using var document = JsonDocument.Parse(schema.Text);
            var exception = Record.Exception(() => new JsonSchemaValidator(document.RootElement));
            Assert.True(exception is null, $"{schema.FileName}: {exception?.Message}");
        }
    }

    [Fact]
    public void Members_left_out_when_null_are_optional_and_never_null()
    {
        using var catalog = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.Catalog).Text);
        var flag = catalog.RootElement.GetProperty("$defs").GetProperty("ObservationFlag");
        var provenance = catalog.RootElement.GetProperty("$defs").GetProperty("Provenance");

        // [JsonIgnore(WhenWritingNull)]: absent rather than null.
        Assert.DoesNotContain("label", flag.GetProperty("required").EnumerateArray().Select(r => r.GetString()));
        Assert.Equal("string", flag.GetProperty("properties").GetProperty("label").GetProperty("type").GetString());
        // Written with nulls (catalog.json): always present, may be null.
        Assert.Contains("sourceUpdatedAt", provenance.GetProperty("required").EnumerateArray().Select(r => r.GetString()));
        Assert.Equal(["string", "null"],
            provenance.GetProperty("properties").GetProperty("sourceUpdatedAt").GetProperty("type").EnumerateArray().Select(t => t.GetString()));
        Assert.False(flag.GetProperty("additionalProperties").GetBoolean());
    }

    [Theory]
    [InlineData("""{"schemaVersion":4,"level":"lau","bounds":{"RO_1017":[23.1,45.2,23.3,45.4]}}""", null)]
    [InlineData("""{"schemaVersion":4,"level":"lau","bounds":{"RO_1017":[23.1,45.2,23.3]}}""", "/bounds/RO_1017 has 3 items")]
    [InlineData("""{"schemaVersion":4,"level":"county","bounds":{}}""", "/level is \"county\", expected one of")]
    [InlineData("""{"schemaVersion":4,"level":"lau"}""", "/ lacks the required member 'bounds'")]
    [InlineData("""{"schemaVersion":4,"level":"lau","bounds":{},"extra":1}""", "/extra is not a declared member")]
    [InlineData("""{"level":"lau","bounds":{}}""", "/ lacks the required member 'schemaVersion'")]
    [InlineData("""{"schemaVersion":3,"level":"lau","bounds":{}}""", "/schemaVersion")]
    public void Validator_reports_each_rule_with_its_pointer(string json, string? error)
    {
        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.Bounds).Text);
        using var instance = JsonDocument.Parse(json);

        var errors = new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement);

        if (error is null)
        {
            Assert.Empty(errors);
        }
        else
        {
            Assert.Contains(errors, e => e.StartsWith(error, StringComparison.Ordinal));
        }
    }

    [Theory]
    [InlineData("""["population","RO111","2024",555957]""", true)]
    [InlineData("""["population","RO111","2024-Q2",1.5,null]""", true)]
    [InlineData("""["population","RO111","2024-06",1,"p"]""", true)]
    [InlineData("""["population","RO111","2025-2026",1]""", true)]
    [InlineData("""["population","RO111","2024",null]""", false)]
    [InlineData("""["population","RO111","24",1]""", false)]
    [InlineData("""["population","RO111","2024",1,"p","x"]""", false)]
    [InlineData("""["population","RO111","2024"]""", false)]
    public void Observation_rows_are_tuples_of_the_columns(string row, bool valid)
    {
        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.ObservationsYear).Text);
        using var instance = JsonDocument.Parse(
            $$"""{"schemaVersion":4,"datasetId":"x","year":"2024","attribution":"a","sources":[],"contents":[],"disclaimer":"d","columns":["indicator","geo","period","value","flag"],"rows":[{{row}}]}""");

        var errors = new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement);

        Assert.Equal(valid, errors.Count == 0);
    }

    [Fact]
    public void Validator_refuses_a_keyword_it_does_not_check()
    {
        using var schema = JsonDocument.Parse("""{"type":"string","minLength":2}""");

        var exception = Assert.Throws<InvalidDataException>(() => new JsonSchemaValidator(schema.RootElement));

        Assert.Contains("minLength", exception.Message, StringComparison.Ordinal);
    }
}
