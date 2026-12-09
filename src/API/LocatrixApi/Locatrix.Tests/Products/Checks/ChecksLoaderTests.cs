using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Checks;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Checks;

/// <summary>
/// The two-source checks files (ADR-0042): the committed ones load, match their schema and name only indicators the
/// pipeline builds; a bad file stops the build naming the file and the problem; the schema and the records agree.
/// </summary>
public class ChecksLoaderTests
{
    private const string Path = "Countries/XF/checks.json";

    private static readonly string SchemaFile = System.IO.Path.Combine(
        RepoPaths.Root, "src", "API", "LocatrixApi", "Locatrix.BusinessLogic", "Core", "Specs", "checks.schema.json");

    private static ICountryPack[] Packs => [new RomaniaPack(null!, null!, null!)];

    [Fact]
    public void The_committed_checks_load_and_name_indicators_the_pipeline_builds()
    {
        var files = ChecksLoader.EmbeddedFiles(Packs);
        var checks = ChecksLoader.Load(files, TextTranslations.EmbeddedLanguages);

        Assert.Equal("Countries/RO/checks.json", Assert.Single(files).Path);
        Assert.Equal(
            ["ro-schools-ministry-osm", "ro-pharmacies-ins-osm", "ro-hospitals-ins-osm", "ro-hospitals-ins-ms", "ro-hospital-beds-ins-ms",
             "ro-family-doctors-ins-cnas", "ro-population-domicile-census", "ro-accommodation-ins-situr",
             "ro-firms-mf-filers-ins-enterprises", "ro-firms-eurostat-births-onrc-registrations", "ro-firms-ins-staff-mf-employees"],
            checks.Select(c => c.Id));
        Assert.All(checks, c => Assert.All(TextTranslations.EmbeddedLanguages, l => Assert.Equal(2, c.Translations.Count(t => t.Language == l))));
        Assert.All(checks, c => Assert.DoesNotContain("error", c.Description, StringComparison.OrdinalIgnoreCase));
        Assert.All(checks, c => Assert.Contains("The two sources differ here", c.Description, StringComparison.Ordinal));
        Assert.Equal(["schools", "kindergartens"], checks[0].B.Indicators);
    }

    [Fact]
    public void The_committed_checks_match_their_schema()
    {
        using var schema = JsonDocument.Parse(File.ReadAllText(SchemaFile));
        var validator = new JsonSchemaValidator(schema.RootElement);
        foreach (var file in ChecksLoader.EmbeddedFiles(Packs))
        {
            using var document = JsonDocument.Parse(file.Json);
            Assert.Empty(validator.Validate(document.RootElement));
            Assert.Equal("../../Core/Specs/checks.schema.json", document.RootElement.GetProperty("$schema").GetString());
        }
    }

    public static TheoryData<string, Type> Shapes => new()
    {
        { "", typeof(ChecksSpecFile) },
        { "check", typeof(CheckSpecFile) },
        { "side", typeof(CheckSideSpecFile) },
    };

    [Theory]
    [MemberData(nameof(Shapes))]
    public void The_schema_lists_the_members_and_required_members_of_each_record(string def, Type record)
    {
        var root = JsonNode.Parse(File.ReadAllText(SchemaFile))!.AsObject();
        var shape = def == "" ? root : root["$defs"]![def]!.AsObject();
        var parameters = record.GetConstructors().Single().GetParameters();
        string Name(ParameterInfo p) =>
            record.GetProperty(p.Name!)?.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? JsonNamingPolicy.CamelCase.ConvertName(p.Name!);

        Assert.Equal(parameters.Select(Name).Order(StringComparer.Ordinal), shape["properties"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(
            parameters.Where(p => !p.HasDefaultValue).Select(Name).Order(StringComparer.Ordinal),
            shape["required"]!.AsArray().Select(n => n!.GetValue<string>()).Order(StringComparer.Ordinal));
        Assert.False(shape["additionalProperties"]!.GetValue<bool>());
    }

    [Fact]
    public void The_schema_allows_the_values_the_loader_allows()
    {
        var defs = JsonNode.Parse(File.ReadAllText(SchemaFile))!["$defs"]!;
        static List<string> Strings(JsonNode? node) => [.. node!.AsArray().Select(n => n!.GetValue<string>()).Order(StringComparer.Ordinal)];
        Assert.Equal(Constants(typeof(CheckTests)), Strings(defs["check"]!["properties"]!["tests"]!["items"]!["enum"]));
        Assert.Equal(Constants(typeof(GeoLevels)), Strings(defs["check"]!["properties"]!["level"]!["enum"]));
        Assert.Equal(CheckPeriodRules.All.Order(StringComparer.Ordinal), Strings(defs["check"]!["properties"]!["periods"]!["enum"]));
    }

    [Fact]
    public void A_valid_file_loads_with_its_defaults_and_translations()
    {
        var check = Assert.Single(Load(Check()));

        Assert.Equal(("xf-people", "People: two counts", "lau", CheckPeriodRules.Latest), (check.Id, check.Title, check.Level, check.Periods));
        Assert.Equal("a/people", check.A.ToString());
        Assert.Equal("b/people + children", check.B.ToString());
        Assert.Equal([CheckTests.BAboveA, CheckTests.AOnly], check.Tests);
        Assert.Contains(check.Translations, t => t is { Language: "ro", English: "People: two counts", Translation: "Oameni: două numărători" });
    }

    [Theory]
    [InlineData("\"extra\": 1,", "extra")]
    [InlineData("\"level\": \"street\",", "unknown level 'street'")]
    [InlineData("\"periods\": \"earliest\",", "unknown period rule 'earliest'")]
    public void A_bad_member_names_the_file_and_the_problem(string member, string problem)
    {
        var json = Check().Replace("\"level\": \"lau\",", member.StartsWith("\"level\"", StringComparison.Ordinal) ? member : "\"level\": \"lau\", " + member, StringComparison.Ordinal);
        var ex = Assert.Throws<InvalidDataException>(() => Load(json));
        Assert.StartsWith($"Checks file {Path}:", ex.Message, StringComparison.Ordinal);
        Assert.Contains(problem, ex.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("\"id\": \"xf-people\"", "\"id\": \"people\"", "must be lower-case words joined by '-', starting with 'xf-'")]
    [InlineData("[\"b-above-a\", \"a-only\"]", "[\"b-above-a\", \"b-above-a\"]", "a test is listed twice")]
    [InlineData("[\"b-above-a\", \"a-only\"]", "[\"more\"]", "unknown test 'more'")]
    [InlineData("[\"b-above-a\", \"a-only\"]", "[]", "'tests' is empty")]
    [InlineData("\"ro\": \"Oameni: două numărători\"", "\"fr\": \"Gens\"", "'fr' is not a catalog language")]
    [InlineData(", \"ro\": \"Oameni: două numărători\"", "", "needs its 'ro' text")]
    [InlineData("\"plus\": [\"children\"]", "\"plus\": [\"people\"]", "an indicator is listed twice")]
    [InlineData("\"plus\": [\"children\"]", "\"plus\": []", "'plus' is empty")]
    [InlineData("\"datasetId\": \"b\", \"indicatorId\": \"people\", \"plus\": [\"children\"]", "\"datasetId\": \"a\", \"indicatorId\": \"people\"", "both sides are the same indicator")]
    [InlineData("\"indicatorId\": \"people\" }", "\"indicatorId\": \"People\" }", "'People' is not an indicator id")]
    public void A_bad_check_names_the_file_and_the_problem(string find, string replace, string problem)
    {
        var json = Check();
        Assert.Contains(find, json, StringComparison.Ordinal);
        var ex = Assert.Throws<InvalidDataException>(() => Load(json.Replace(find, replace, StringComparison.Ordinal)));
        Assert.StartsWith($"Checks file {Path}:", ex.Message, StringComparison.Ordinal);
        Assert.Contains(problem, ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_missing_member_a_null_or_broken_json_stops_the_build()
    {
        Assert.Contains("tests", Assert.Throws<InvalidDataException>(() => Load(Check().Replace(", \"tests\": [\"b-above-a\", \"a-only\"]", "", StringComparison.Ordinal))).Message, StringComparison.Ordinal);
        Assert.StartsWith($"Checks file {Path}:", Assert.Throws<InvalidDataException>(() => Load(Check().Replace("\"level\": \"lau\"", "\"level\": null", StringComparison.Ordinal))).Message, StringComparison.Ordinal);
        Assert.StartsWith($"Checks file {Path}:", Assert.Throws<InvalidDataException>(() => Load("{\"checks\": [")).Message, StringComparison.Ordinal);
        Assert.Contains("'checks' is empty", Assert.Throws<InvalidDataException>(() => Load("{\"checks\": []}")).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_file_outside_its_country_folder_or_a_repeated_id_stops_the_build()
    {
        Assert.Contains("must be at Countries/XF/checks.json", Assert.Throws<InvalidDataException>(() =>
            ChecksLoader.Load([new ChecksFileText("Countries/XF/Specs/checks.json", "XF", Check())], ["ro"])).Message, StringComparison.Ordinal);
        var twice = "{\"checks\": [" + CheckObject() + ", " + CheckObject() + "]}";
        Assert.Contains("check id 'xf-people' is also used", Assert.Throws<InvalidDataException>(() => Load(twice)).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Inputs_are_checked_against_what_the_pipeline_builds()
    {
        var checks = Load(Check());
        var buildable = new Dictionary<string, IReadOnlyCollection<string>>(StringComparer.Ordinal)
        {
            ["a"] = ["people"],
            ["b"] = ["people", "children"],
        };
        ChecksLoader.CheckInputs(checks, buildable);

        buildable["b"] = ["people"];
        var ex = Assert.Throws<InvalidDataException>(() => ChecksLoader.CheckInputs(checks, buildable));
        Assert.Equal($"Checks file {Path}: check xf-people: side b indicator 'children' not in dataset 'b'.", ex.Message);

        buildable.Remove("a");
        Assert.Contains("side a dataset 'a' is not built by the pipeline", Assert.Throws<InvalidDataException>(() => ChecksLoader.CheckInputs(checks, buildable)).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_committed_checks_name_only_buildable_indicators()
    {
        // The DI container runs this check at start-up with every builder; here against the published catalog's ids.
        var checks = ChecksLoader.Load(ChecksLoader.EmbeddedFiles(Packs), TextTranslations.EmbeddedLanguages);
        using var catalog = JsonDocument.Parse(File.ReadAllBytes(System.IO.Path.Combine(RepoPaths.PublishedData, "catalog.json")));
        var buildable = catalog.RootElement.GetProperty("datasets").EnumerateArray().ToDictionary(
            d => d.GetProperty("id").GetString()!,
            d => (IReadOnlyCollection<string>)[.. d.GetProperty("indicators").EnumerateArray().Select(i => i.GetProperty("id").GetString()!)],
            StringComparer.Ordinal);
        ChecksLoader.CheckInputs(checks, buildable);
    }

    [Fact]
    public void A_pack_naming_a_file_that_is_not_embedded_stops_the_build()
    {
        var ex = Assert.Throws<InvalidDataException>(() => ChecksLoader.EmbeddedFiles([new MissingChecksPack()]));
        Assert.StartsWith("Checks file Countries/XX/checks.json:", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_hash_changes_with_the_file()
    {
        var one = ChecksLoader.Hash([new ChecksFileText(Path, "XF", Check())]);
        Assert.Equal(one, ChecksLoader.Hash([new ChecksFileText(Path, "XF", Check())]));
        Assert.NotEqual(one, ChecksLoader.Hash([new ChecksFileText(Path, "XF", Check().Replace("lau", "nuts3", StringComparison.Ordinal))]));
    }

    internal static string CheckObject() => """
        {
          "id": "xf-people", "title": { "en": "People: two counts", "ro": "Oameni: două numărători" },
          "description": { "en": "The two sources differ here: dates.", "ro": "Cele două surse diferă aici: date." },
          "level": "lau",
          "a": { "datasetId": "a", "indicatorId": "people" },
          "b": { "datasetId": "b", "indicatorId": "people", "plus": ["children"] }, "tests": ["b-above-a", "a-only"]
        }
        """;

    private static string Check() => "{\n\"checks\": [" + CheckObject() + "]\n}";

    private static IReadOnlyList<CheckDeclaration> Load(string json) => ChecksLoader.Load([new ChecksFileText(Path, "XF", json)], ["ro"]);

    private static IOrderedEnumerable<string> Constants(Type type) =>
        type.GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (string)f.GetRawConstantValue()!)
            .Order(StringComparer.Ordinal);

    private sealed class MissingChecksPack : ICountryPack
    {
        public string Code => "XX";

        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];

        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Name => "Nowhere";

        public string Adjective => "Nowherean";

        public string SpecsFolder => "Countries/XX/Specs";

        public string TranslationsFolder => "Localisation";

        public string? ChecksFile => "Countries/XX/checks.json";

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public IReadOnlyList<Domain.Catalog.CategoryInfo> Categories => [];

        public Task<Locatrix.BusinessLogic.Core.Geography.GeographyReference> LoadGeographyAsync(Locatrix.BusinessLogic.Core.Abstractions.IRawStore raw, Locatrix.BusinessLogic.Core.Pipeline.IssueLog issues, CancellationToken ct) =>
            throw new NotSupportedException();

        public IReadOnlyList<Domain.Catalog.GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => [];

        public Domain.Catalog.CountryInfo CountryInfo(Locatrix.BusinessLogic.Core.Geography.GeographyReference geography, CountryBoundaries boundaries) =>
            throw new NotSupportedException();
    }
}
