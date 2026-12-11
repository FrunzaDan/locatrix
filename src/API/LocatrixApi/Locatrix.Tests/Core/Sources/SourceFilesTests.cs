using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Core.Specs;

namespace Locatrix.Tests.Core.Sources;

/// <summary>The source files (ADR-0060): the committed ones load, a bad one stops start-up naming it, and the schema matches the record.</summary>
public class SourceFilesTests
{
    private const string Path = "Sources/Test/test-source.source.json";

    private const string Valid = """
        {
          "$schema": "../../Core/Sources/source.schema.json",
          "id": "test-source",
          "name": "A test source",
          "publisher": "A publisher",
          "url": "https://example.org/data",
          "licence": { "id": "CC0-1.0", "name": "CC0", "url": "https://creativecommons.org/publicdomain/zero/1.0/", "commercialUse": "allowed" },
          "attribution": "Source: a test",
          "checked": "2026-12-06",
          "comments": ["A note."]
        }
        """;

    private static readonly string BusinessLogic = System.IO.Path.Combine(
        DatasetSpecLoaderTests.RepoRoot(), "src", "API", "LocatrixApi", "Locatrix.BusinessLogic");

    private static readonly Lazy<JsonObject> Schema = new(() =>
        JsonNode.Parse(File.ReadAllText(System.IO.Path.Combine(BusinessLogic, "Core", "Sources", "source.schema.json")))!.AsObject());

    private static string[] Strings(JsonNode? array) => [.. array!.AsArray().Select(n => n!.GetValue<string>())];

    private static InvalidDataException Rejects(string json, string path = Path) =>
        Assert.Throws<InvalidDataException>(() => SourceFiles.Load([(path, json)]));

    [Fact]
    public void A_valid_file_becomes_a_source()
    {
        var source = Assert.Single(SourceFiles.Load([(Path, Valid)]));
        Assert.Equal("test-source", source.Id);
        Assert.Equal("Source: a test", source.Attribution);
        Assert.Equal(new Licence("CC0-1.0", "CC0", "https://creativecommons.org/publicdomain/zero/1.0/", CommercialUse.Allowed), source.Licence);
    }

    [Fact]
    public void Every_committed_file_is_embedded_and_loads()
    {
        var onDisk = Directory.GetFiles(BusinessLogic, "*.source.json", SearchOption.AllDirectories)
            .Select(f => System.IO.Path.GetRelativePath(BusinessLogic, f).Replace('\\', '/'))
            .Where(f => !f.StartsWith("bin/", StringComparison.Ordinal) && !f.StartsWith("obj/", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal);
        Assert.Equal(onDisk, SourceFiles.EmbeddedFiles().Select(f => f.Path));
        Assert.Equal(SourceFiles.EmbeddedFiles().Count, SourceFiles.Embedded.Count);
    }

    [Fact]
    public void Every_committed_file_is_in_the_folder_of_its_module_and_names_the_schema()
    {
        foreach (var (path, json) in SourceFiles.EmbeddedFiles())
        {
            using var document = JsonDocument.Parse(json);
            var expected = path.StartsWith("Countries/", StringComparison.Ordinal) ? "../../../../Core/Sources/source.schema.json" : "../../Core/Sources/source.schema.json";
            Assert.Equal(expected, document.RootElement.GetProperty("$schema").GetString());
            Assert.Matches(@"^(Countries/[A-Z]{2}/)?Sources/[A-Za-z0-9]+/[a-z0-9-]+\.source\.json$", path);
        }
    }

    [Fact]
    public void Every_registry_property_finds_its_source()
    {
        var properties = typeof(SourceRegistry).GetProperties(BindingFlags.Public | BindingFlags.Static).Where(p => p.PropertyType == typeof(SourceInfo));
        foreach (var property in properties)
        {
            Assert.NotNull(property.GetValue(null));
        }

        Assert.Throws<KeyNotFoundException>(() => SourceRegistry.ById("no-such-source"));
    }

    [Fact]
    public void A_duplicate_id_names_both_files()
    {
        var error = Assert.Throws<InvalidDataException>(() => SourceFiles.Load([(Path, Valid), ("Sources/Other/test-source.source.json", Valid)]));
        Assert.Contains("Sources/Other/test-source.source.json", error.Message, StringComparison.Ordinal);
        Assert.Contains(Path, error.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("\"url\": \"https://example.org/data\"", "\"url\": \"http://example.org/data\"", "url")]
    [InlineData("\"url\": \"https://creativecommons.org/publicdomain/zero/1.0/\"", "\"url\": \"creativecommons.org\"", "licence.url")]
    [InlineData("\"commercialUse\": \"allowed\"", "\"commercialUse\": \"yes\"", "commercialUse")]
    [InlineData("\"attribution\": \"Source: a test\"", "\"attribution\": \" \"", "attribution")]
    [InlineData("\"id\": \"test-source\"", "\"id\": \"Test_Source\"", "lower-case")]
    [InlineData("\"checked\": \"2026-12-06\"", "\"checked\": \"yesterday\"", "checked")]
    [InlineData("\"name\": \"A test source\",", "", "name")]
    [InlineData("\"publisher\": \"A publisher\"", "\"publisher\": \"A publisher\", \"extra\": 1", "extra")]
    public void A_bad_file_is_rejected_naming_the_file_and_the_problem(string from, string to, string expected)
    {
        var error = Rejects(Valid.Replace(from, to, StringComparison.Ordinal));
        Assert.Contains(Path, error.Message, StringComparison.Ordinal);
        Assert.Contains(expected, error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_file_must_be_named_after_its_id() =>
        Assert.Contains("must be named test-source.source.json", Rejects(Valid, "Sources/Test/other.source.json").Message, StringComparison.Ordinal);

    [Fact]
    public void The_schema_lists_the_members_and_required_members_of_the_record()
    {
        AssertShape(Schema.Value, typeof(SourceFile));
        AssertShape(Schema.Value["properties"]!["licence"]!.AsObject(), typeof(SourceLicenceFile));
        AssertShape(Schema.Value["properties"]!["logo"]!.AsObject(), typeof(SourceLogoFile));
    }

    [Fact]
    public void A_logo_hint_is_carried_in_memory_and_not_published()
    {
        var json = Valid.Replace("\"checked\"", "\"logo\": { \"from\": \"https://example.org/\" },\n  \"checked\"", StringComparison.Ordinal);
        var source = Assert.Single(SourceFiles.Load([(Path, json)]));
        Assert.Equal(new SourceLogoHint(From: "https://example.org/"), source.LogoHint);
        Assert.DoesNotContain("logoHint", JsonSerializer.Serialize(source, JsonSerializerOptions.Web), StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("{ \"from\": \"https://example.org/\", \"none\": \"why\" }", "exactly one")]
    [InlineData("{ }", "exactly one")]
    [InlineData("{ \"image\": \"http://example.org/logo.png\" }", "logo.image")]
    [InlineData("{ \"none\": \" \" }", "logo.none")]
    public void A_bad_logo_hint_is_rejected(string logo, string expected) =>
        Assert.Contains(expected, Rejects(Valid.Replace("\"checked\"", $"\"logo\": {logo},\n  \"checked\"", StringComparison.Ordinal)).Message, StringComparison.Ordinal);

    [Fact]
    public void The_schema_allows_the_commercial_use_values_the_loader_allows() =>
        Assert.Equal(
            new[] { CommercialUse.Allowed, CommercialUse.NotAllowed, CommercialUse.Unconfirmed }.Order(StringComparer.Ordinal),
            Strings(Schema.Value["properties"]!["licence"]!["properties"]!["commercialUse"]!["enum"]).Order(StringComparer.Ordinal));

    private static void AssertShape(JsonObject shape, Type record)
    {
        var parameters = record.GetConstructors().Single().GetParameters();
        var names = parameters.ToDictionary(p => p.Name!, p => JsonName(record, p), StringComparer.Ordinal);
        Assert.Equal(names.Values.Order(StringComparer.Ordinal), shape["properties"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(
            parameters.Where(p => !p.HasDefaultValue && !IsNullable(p)).Select(p => names[p.Name!]).Order(StringComparer.Ordinal),
            Strings(shape["required"]).Order(StringComparer.Ordinal));
        Assert.False(shape["additionalProperties"]!.GetValue<bool>());
    }

    private static bool IsNullable(ParameterInfo parameter) => new NullabilityInfoContext().Create(parameter).WriteState == NullabilityState.Nullable;

    private static string JsonName(Type record, ParameterInfo parameter) =>
        record.GetProperty(parameter.Name!)?.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name
        ?? JsonNamingPolicy.CamelCase.ConvertName(parameter.Name!);
}
