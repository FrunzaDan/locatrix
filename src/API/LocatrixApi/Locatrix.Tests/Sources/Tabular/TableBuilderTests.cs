using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Sources.Tabular;

/// <summary>
/// The <c>table</c> builder on lines of MDLPA's real PNRR charging-station list (header "Beneficiar | Județ | Statii",
/// names in capitals): places by name within the county, the file's TOTAL row, sums up the levels, and every row left out
/// in the build report.
/// </summary>
public sealed class TableBuilderTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("locatrix-table-").FullName;

    private static readonly string[][] Rows =
    [
        ["", "Tabel stații de reîncărcare pe UAT-uri și județe", "", "", ""],
        ["ConcatBenefJud", "Beneficiar", "Județ", "Statii", "Rata"],
        ["AIUDALBA", "AIUD", "ALBA", "10", "1.5"],
        ["ALBA IULIAALBA", "ALBA IULIA", "ALBA", "43", ""],
        ["BUCUREȘTIBUCUREȘTI", "BUCUREȘTI", "BUCUREȘTI", "5", "x"],
        ["ABRUDALBA", "ABRUD", "ALBA", "10", ""],
        ["", "", "", "", ""],
        ["AIUDALBA", "AIUD", "ALBA", "2", "2.5"],
        ["", "TOTAL", "", "70", ""],
    ];

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    [Fact]
    public void Rows_become_values_of_their_places_with_sums_and_the_file_total()
    {
        var issues = new IssueLog();
        var context = new BuildContext(new FileRawStore(_directory, new Dictionary<string, byte[]>()), TestGeography.Create(), issues);
        var observations = new TableBuilder(TableKindTests.Load()).ReadRows(Rows, "2024", context);
        var stations = Values(observations, "test_stations");

        // Aiud's two rows add up (a sum indicator); ABRUD is not in the test geography, so it is reported and left out.
        Assert.Equal(new Dictionary<string, double> { ["RO_1213"] = 12, ["RO_1017"] = 43, ["RO_179132"] = 5, ["RO"] = 70 }, stations);
        Assert.Equal(new Dictionary<string, double> { ["RO_1213"] = 1.5 }, Values(observations, "test_rate"));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("ABRUD", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("'x'", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.DuplicateObservation && i.Message.Contains("test_rate RO_1213 2024", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "value.rows_added" && i.Message.Contains("RO_1213 2024", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "value.empty" && i.Message.Contains("2 empty cells of test_rate", StringComparison.Ordinal));
    }

    [Fact]
    public void A_categorical_column_keeps_its_labels_and_leaves_out_a_code_that_is_not_listed()
    {
        static System.Text.Json.Nodes.JsonObject Category(int code, string label) => new() { ["code"] = code, ["label"] = new System.Text.Json.Nodes.JsonObject { ["en"] = label, ["ro"] = label + " ro" } };
        var spec = TableKindTests.Load(TableKindTests.Edit(o =>
        {
            var rate = o["indicators"]![1]!.AsObject();
            rate["decimals"] = 0;
            rate.Remove("direction");
            rate["categories"] = new System.Text.Json.Nodes.JsonArray(Category(1, "city"), Category(2, "town"));
        }));
        string[][] rows = [Rows[0], Rows[1], ["", "AIUD", "ALBA", "1", "2"], ["", "ALBA IULIA", "ALBA", "1", "4"]];
        var issues = new IssueLog();

        var observations = new TableBuilder(spec).ReadRows(rows, "2024", new BuildContext(new FileRawStore(_directory, new Dictionary<string, byte[]>()), TestGeography.Create(), issues));

        Assert.Equal([(1, "city"), (2, "town")], spec.Indicators[1].Definition.Categories!.Select(c => (c.Code, c.Label)));
        Assert.Equal(new Dictionary<string, double> { ["RO_1213"] = 2 }, Values(observations, "test_rate"));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("not a category", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_csv_from_a_ckan_package_is_built_with_county_sums_and_the_file_total_kept()
    {
        var spec = TableKindTests.Load(TableKindTests.Edit(o =>
        {
            o["format"] = new System.Text.Json.Nodes.JsonObject { ["type"] = "csv", ["delimiter"] = ";", ["encoding"] = "utf-8", ["headerRow"] = 2 };
            o["input"]!["ckan"]!["resource"] = "lista";
        }));
        var package = """
            {"success": true, "result": {"name": "a-package", "title": "A package", "license_id": "CC-BY-4.0", "metadata_modified": "2024-07-03T08:32:32",
             "resources": [{"name": "Lista statii", "format": "CSV", "url": "https://data.gov.ro/a/lista.csv"}, {"name": "Nota", "format": "PDF", "url": "https://data.gov.ro/a/nota.pdf"}]}}
            """;
        var csv = string.Join("\r\n", Rows.Select(r => string.Join(';', r)));
        var raw = new FileRawStore(_directory, new Dictionary<string, byte[]>
        {
            ["https://data.gov.ro/api/3/action/package_show?id=a-package"] = Encoding.UTF8.GetBytes(package),
            ["https://data.gov.ro/a/lista.csv"] = [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(csv)], // with a byte-order mark
        });
        var issues = new IssueLog();

        var output = await new TableBuilder(spec).BuildAsync(new BuildContext(raw, TestGeography.Create(), issues, new RomaniaPack(null!, null!, null!)), TestContext.Current.CancellationToken);

        var stations = Values(output.Observations, "test_stations");
        Assert.Equal(55, stations["RO121"]); // Aiud 12 + Alba Iulia 43: every UAT of Alba has a value
        Assert.Equal(5, stations["RO321"]);
        Assert.Equal(70, stations["RO"]); // the file's TOTAL row; no national sum (Caraș-Severin has no UAT value)
        Assert.Equal(["https://data.gov.ro/a/lista.csv"], output.Dataset.SourceUrls);
        Assert.Equal("2024-07-03", output.Dataset.SourceUpdatedAt);
        Assert.Equal(["pnrr-ev-chargers"], output.Dataset.SourceIds);
        Assert.Equal(["data-gov-ro", "pnrr-ev-chargers"], raw.Folders.Order(StringComparer.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "source.resource_skipped");
    }

    [Fact]
    public async Task A_changed_licence_or_a_missing_column_fails_the_build()
    {
        var raw = new FileRawStore(_directory, new Dictionary<string, byte[]>
        {
            ["https://data.gov.ro/api/3/action/package_show?id=a-package"] = Encoding.UTF8.GetBytes("""
                {"success": true, "result": {"name": "a-package", "title": "A", "license_id": "other", "resources": []}}
                """),
        });
        var context = new BuildContext(raw, TestGeography.Create(), new IssueLog());
        var licence = await Assert.ThrowsAsync<InvalidDataException>(() => new TableBuilder(TableKindTests.Load()).BuildAsync(context, TestContext.Current.CancellationToken));
        Assert.Contains("licence", licence.Message, StringComparison.Ordinal);

        var missing = Assert.Throws<InvalidDataException>(() => new TableBuilder(TableKindTests.Load()).ReadRows([Rows[0], ["Beneficiar", "Județ", "Total"]], "2024", context));
        Assert.Contains("no column 'Stații'", missing.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_resource_pattern_must_pick_exactly_one_resource()
    {
        var package = new CkanPackage("p", "P", "CC-BY-4.0", null,
        [
            new CkanResource("Lista 2024", "XLSX", "https://x.org/a/lista-2024.xlsx", null),
            new CkanResource("Lista 2025", "XLSX", "https://x.org/a/lista-2025.xlsx", null),
        ]);
        Assert.Equal("Lista 2025", TabularInput.ChooseResource(package, "2025").Name);
        Assert.Equal("Lista 2024", TabularInput.ChooseResource(package, @"lista-2024\.xlsx$").Name);
        Assert.Contains("2 resources match", Assert.Throws<InvalidDataException>(() => TabularInput.ChooseResource(package, "lista")).Message, StringComparison.Ordinal);
        Assert.Contains("no resource matches", Assert.Throws<InvalidDataException>(() => TabularInput.ChooseResource(package, "csv")).Message, StringComparison.Ordinal);
        Assert.Equal("data-gov-ro", TabularInput.PortalFolder("https://data.gov.ro"));
    }

    private static Dictionary<string, double> Values(IEnumerable<Observation> observations, string indicator) =>
        observations.Where(o => o.IndicatorId == indicator).ToDictionary(o => o.GeoId, o => o.Value);

    [Fact]
    public void Csv_text_is_decoded_in_the_declared_encoding()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Assert.Equal("Caraş-Severin", TableFileReader.Decode(Encoding.GetEncoding(1250).GetBytes("Caraş-Severin"), "windows-1250"));
        Assert.Equal("Județ", TableFileReader.Decode([.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes("Județ")], "utf-8"));
    }

    /// <summary>Serves fixed bytes per URL from files in a folder, and records the cache folders asked for.</summary>
    private sealed class FileRawStore(string directory, IReadOnlyDictionary<string, byte[]> files) : IRawStore
    {
        public HashSet<string> Folders { get; } = [];

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            Folders.Add(sourceId);
            var bytes = files.TryGetValue(url, out var found) ? found : throw new FileNotFoundException(url);
            var path = System.IO.Path.Combine(directory, $"{Folders.Count}-{Math.Abs(url.GetHashCode(StringComparison.Ordinal))}.bin");
            File.WriteAllBytes(path, bytes);
            return Task.FromResult(new RawFile(url, path, "", DateTimeOffset.UnixEpoch, true));
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }
}
