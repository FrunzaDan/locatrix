using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>
/// ADR-0063: every published file carries <c>schemaVersion</c>; the pipeline's readers read the current contract and,
/// for one release, the files of the contract before, and refuse any other version, or none, rather than misread it.
/// </summary>
public class ContractVersionTests
{
    private const string Rows = """
        "columns":["indicator","geo","period","value"],"rows":[["pop","RO","2024",19000000]]
        """;

    private const string Series = """
        "indicators":["pop"],"places":["RO"],"periods":["2024"],"series":[{"indicator":0,"period":0,"values":[19000000]}]
        """;

    [Theory]
    [InlineData(ContractVersion.Current, true)]
    [InlineData(ContractVersion.Previous, true)]
    [InlineData(null, false)]
    [InlineData(ContractVersion.Previous - 1, false)]
    [InlineData(ContractVersion.Current + 1, false)]
    public void Files_of_the_contract_and_of_the_one_before_are_read_and_others_refused(int? version, bool readable)
    {
        var store = new MemoryStore();
        store.Write("datasets/pop/observations.json", Observations(version));
        var reader = new ObservationsReader(store);

        if (readable)
        {
            Assert.Equal(19_000_000, Assert.Single(reader.Read(Dataset())).Value);
        }
        else
        {
            var error = Assert.Throws<InvalidDataException>(() => reader.Read(Dataset()));
            Assert.Contains("datasets/pop/observations.json", error.Message, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void A_yearly_part_of_an_unknown_version_is_refused()
    {
        var store = new MemoryStore();
        store.Write("datasets/pop/observations.json", Encoding.UTF8.GetBytes("""
            {"schemaVersion":5,"datasetId":"pop","version":"20261201-aaaaaaaa","columns":["indicator","geo","period","value"],
             "parts":[{"year":"2024","path":"datasets/pop/years/2024.json","observationCount":1,"hash":"00000000"}],"coverage":{},"earlier":{}}
            """));
        store.Write("datasets/pop/years/2024.json", Encoding.UTF8.GetBytes($$"""{"schemaVersion":9,"datasetId":"pop","year":"2024",{{Series}}}"""));

        var error = Assert.Throws<InvalidDataException>(() => new ObservationsReader(store).Read(Dataset()));
        Assert.Contains("schema version 9", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_version_that_is_not_a_whole_number_is_refused()
    {
        using var document = JsonDocument.Parse("""{"schemaVersion":"5"}""");
        Assert.Throws<InvalidDataException>(() => PublishedFileVersion.Check(document.RootElement, "x.json"));
    }

    [Theory]
    [InlineData(ContractVersion.Current, null)]
    [InlineData(ContractVersion.Previous, null)]
    [InlineData(null, "another contract")]
    [InlineData(7, "another contract")]
    public void The_keep_check_keeps_current_and_older_files_and_rebuilds_an_unknown_version(int? version, string? problem)
    {
        var store = new MemoryStore();
        store.Write("datasets/pop/observations.json", Observations(version));

        var found = new KeptDatasetCheck(store).Problem(Dataset());

        if (problem is null)
        {
            Assert.Null(found);
        }
        else
        {
            Assert.Contains(problem, found, StringComparison.Ordinal);
        }
    }

    [Theory]
    [InlineData(ContractVersion.Previous)]
    [InlineData(ContractVersion.Current)]
    public void A_build_report_of_the_contract_before_or_of_the_current_one_is_read_as_the_current(int? version)
    {
        var store = new MemoryStore();
        store.Write(BuildReportFiles.FileName, Report(version));

        var report = new BuildReportFiles(store).Read();

        Assert.Equal(ContractVersion.Current, report!.SchemaVersion);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(ContractVersion.Current + 1)]
    public void A_build_report_of_an_unknown_version_is_refused(int? version)
    {
        var store = new MemoryStore();
        store.Write(BuildReportFiles.FileName, Report(version));

        Assert.Throws<InvalidDataException>(() => new BuildReportFiles(store).Read());
    }

    [Theory]
    [InlineData(ContractVersion.Previous, true)]
    [InlineData(ContractVersion.Current, true)]
    [InlineData(2, false)]
    public void The_build_inputs_of_the_contract_before_are_read_and_others_refused(int version, bool readable)
    {
        var bytes = Encoding.UTF8.GetBytes($$"""{"schemaVersion":{{version}},"steps":[]}""");

        if (readable)
        {
            Assert.Empty(PublishedBuildInputs.Parse(bytes)!.Steps);
        }
        else
        {
            Assert.Throws<InvalidDataException>(() => PublishedBuildInputs.Parse(bytes));
        }
    }

    [Theory]
    [InlineData("""{"schemaVersion":5,""", true)]
    [InlineData("""{""", false)]
    [InlineData("""{"schemaVersion":4,""", false)]
    [InlineData("""{"schemaVersion":6,""", false)]
    public void A_place_file_is_copied_from_only_when_it_is_of_the_current_contract(string head, bool copied)
    {
        var file = Encoding.UTF8.GetBytes(head + """
            "id":"RO","version":"20261201-aaaaaaaa","peers":{"count":1},"neighbours":[],"datasets":[],"missing":[]}
            """);

        Assert.Equal(copied, PreviousPlaceFile.Read(file, new HashSet<string>()) is not null);
    }

    [Fact]
    public void An_overlays_version_follows_its_content_and_not_the_contracts_number()
    {
        static byte[] File(int contract, string name) =>
            Encoding.UTF8.GetBytes($$"""{"type":"FeatureCollection","schemaVersion":{{contract}},"attribution":"a","features":["{{name}}"]}""");

        var hash = ArtifactVersion.OverlayHash(File(ContractVersion.Current, "a"), null);

        // The version contract 4 gave the same layer: SHA-256 of that file.
        Assert.Equal(ArtifactVersion.FileHash(File(4, "a")), hash);
        Assert.NotEqual(ArtifactVersion.OverlayHash(File(ContractVersion.Current, "b"), null), hash);
    }

    private static byte[] Observations(int? version) => Encoding.UTF8.GetBytes(
        $$"""{{{(version is { } v ? $"\"schemaVersion\":{v}," : "")}}"datasetId":"pop","version":"20261201-aaaaaaaa",{{(version == ContractVersion.Previous ? Rows : Series)}}}""");

    private static byte[] Report(int? version) => Encoding.UTF8.GetBytes(
        $$"""{{{(version is { } v ? $"\"schemaVersion\":{v}," : "")}}"generatedAt":"2026-12-01T00:00:00+00:00","steps":[]}""");

    private static DatasetInfo Dataset() =>
        new("pop", "pop", "", "demographics", [], [], "RO", [], "annual", "", [], [], 1, 1, DatasetStatus.Published, "20261201-aaaaaaaa",
            "datasets/pop/observations.json", new Provenance([], DateTimeOffset.UnixEpoch, null, "test", []));

    private sealed class MemoryStore : IArtifactStore
    {
        private readonly Dictionary<string, byte[]> _files = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => _files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => _files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => _files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. _files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal)).Order(StringComparer.Ordinal)];

        public void Delete(string relativePath) => _files.Remove(relativePath);
    }
}
