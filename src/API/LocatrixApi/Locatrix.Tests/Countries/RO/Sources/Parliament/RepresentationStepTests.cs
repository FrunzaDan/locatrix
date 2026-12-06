using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Representation;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Countries.RO.Sources.Parliament;

/// <summary>
/// The source and the step on the real page excerpts served by a fake raw store: constituencies matched to counties by
/// name (never by number), the diaspora kept without a place, member pages read for 2020 and later only, the file
/// versioned by content, its credit, and no personal details anywhere (ADR-0048).
/// </summary>
public class RepresentationStepTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static GeographyReference Geography() => new("RO", "TEST", "test://", [
        new GeoEntity("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
        new GeoEntity("RO213", "RO", GeoLevels.Nuts3, "Iași", "RO", RomanianCodes.Of(nuts: "RO213")),
        new GeoEntity("RO322", "RO", GeoLevels.Nuts3, "Ilfov", "RO", RomanianCodes.Of(nuts: "RO322")),
        new GeoEntity("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(nuts: "RO321")),
    ]);

    [Fact]
    public async Task Constituencies_are_matched_to_counties_by_name_and_the_diaspora_has_no_place()
    {
        var issues = new IssueLog();
        var raw = new FakeCdep();

        var legislatures = await new CdepRepresentationSource(TimeSpan.Zero, TimeSpan.Zero).FetchAsync(Geography(), raw, issues, TestContext.Current.CancellationToken);

        Assert.Equal(["2024", "2020", "2016", "2012", "2008"], legislatures.Select(l => l.Id));
        var latest = legislatures[0];
        Assert.Equal(("deputies", "2024", null), (latest.Chamber, latest.Start, latest.End));
        Assert.Equal([("IAȘI", "RO213"), ("ILFOV", "RO322"), ("BUCUREȘTI", "RO321"), ("DIASPORA", null)],
            latest.Constituencies.Select(c => (c.Name, c.PlaceId)));
        Assert.All(latest.Constituencies, c => Assert.Equal(10, c.Members.Count));
        Assert.DoesNotContain(issues.Issues, i => i.Severity == IssueSeverity.Warning);
        Assert.Contains(issues.Issues, i => i.Code == "representation.no_place" && i.Message.Contains("DIASPORA", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Member_pages_are_read_for_2020_and_2024_only()
    {
        var raw = new FakeCdep();
        var legislatures = await new CdepRepresentationSource(TimeSpan.Zero, TimeSpan.Zero).FetchAsync(Geography(), raw, new IssueLog(), TestContext.Current.CancellationToken);

        var member2024 = legislatures[0].Constituencies[0].Members[0];
        Assert.Equal("Grupul parlamentar al Partidului Național Liberal", member2024.Group);
        Assert.Equal(new MemberCounters(50, 76, 22, 23, 1), member2024.Counters);
        Assert.Equal("Fără adez.", legislatures[0].Constituencies[0].Members[^1].PartyNow);
        Assert.NotNull(legislatures[1].Constituencies[0].Members[0].Counters);
        foreach (var older in legislatures.Skip(2))
        {
            Assert.All(older.Constituencies.SelectMany(c => c.Members), m => Assert.Equal((null, null), (m.Group, m.Counters)));
        }

        Assert.Equal(0, raw.Requests.Count(u => u.Contains("leg=2016", StringComparison.Ordinal) && u.Contains("structura2015.mp", StringComparison.Ordinal)));
        Assert.All(raw.Requests, u => Assert.StartsWith("https://www.cdep.ro/ords/pls/parlam/structura2015.", u, StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_step_writes_the_file_with_the_credit_and_keeps_its_version_when_nothing_changed()
    {
        var store = new Store();
        var step = new RepresentationStep(store, [new CdepRepresentationSource(TimeSpan.Zero, TimeSpan.Zero)]);
        var geographies = new Dictionary<string, GeographyReference> { ["RO"] = Geography() };
        var ct = TestContext.Current.CancellationToken;

        var first = await step.RunAsync(geographies, new FakeCdep(), new DateTimeOffset(2026, 12, 4, 10, 0, 0, TimeSpan.Zero), ct);
        var file = JsonSerializer.Deserialize<RepresentationArtifact>(store.Files["representation/RO.json"], Web)!;

        Assert.Equal(DatasetStatus.Published, first.Status);
        Assert.Matches("^20261204-[0-9a-f]{8}$", file.Version);
        Assert.Equal("Source: Camera Deputaților, cdep.ro", file.Credits!.Attribution);
        Assert.Equal("cdep-deputies", Assert.Single(file.Credits.Sources).Id);
        Assert.Equal(first.RowsPublished, file.Legislatures.Sum(l => l.Constituencies.Sum(c => c.Members.Count)));

        var bytes = store.Files["representation/RO.json"];
        await step.RunAsync(geographies, new FakeCdep(), new DateTimeOffset(2026, 12, 9, 10, 0, 0, TimeSpan.Zero), ct);
        Assert.Equal(bytes, store.Files["representation/RO.json"]);
    }

    [Fact]
    public async Task Both_chambers_go_to_one_file_with_a_credit_each_and_no_personal_details()
    {
        var store = new Store();
        var step = new RepresentationStep(store, [new CdepRepresentationSource(TimeSpan.Zero, TimeSpan.Zero), new SenateRepresentationSource()]);
        var geographies = new Dictionary<string, GeographyReference> { ["RO"] = Geography() };

        var result = await step.RunAsync(geographies, new FakeCdep(), DateTimeOffset.UtcNow, TestContext.Current.CancellationToken);

        Assert.Equal(["RO"], step.CountryCodes);
        var file = JsonSerializer.Deserialize<RepresentationArtifact>(store.Files["representation/RO.json"], Web)!;
        Assert.Equal(["deputies", "deputies", "deputies", "deputies", "deputies", "senate"], file.Legislatures.Select(l => l.Chamber));
        Assert.Equal(["cdep-deputies", "senat-senators"], file.Credits!.Sources.Select(c => c.Id));
        Assert.Equal(4, file.Legislatures[^1].Constituencies.Sum(c => c.Members.Count));
        Assert.DoesNotContain(result.Issues, i => i.Severity == IssueSeverity.Error);
        using var document = JsonDocument.Parse(store.Files["representation/RO.json"]);
        Assert.Empty(PersonalFields.In(document.RootElement));
        Assert.Empty(PersonalFields.ValuesIn(document.RootElement));
        Assert.DoesNotContain("Data nasterii", System.Text.Encoding.UTF8.GetString(store.Files["representation/RO.json"]), StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_captcha_page_is_dropped_from_the_cache_and_asked_for_again()
    {
        var issues = new IssueLog();
        var raw = new FakeCdep(challenges: 1);

        var legislatures = await new CdepRepresentationSource(TimeSpan.Zero, TimeSpan.Zero).FetchAsync(Geography(), raw, issues, TestContext.Current.CancellationToken);

        Assert.Equal(5, legislatures.Count);
        Assert.Contains(issues.Issues, i => i.Code == "representation.challenge");
        Assert.False(File.Exists(raw.Written[0]));
        Assert.False(File.Exists(Path.ChangeExtension(raw.Written[0], ".json")));
        Assert.Equal(raw.Requests[0], raw.Requests[1]);
    }

    [Fact]
    public async Task A_site_that_keeps_asking_for_a_captcha_stops_the_step_without_solving_anything()
    {
        var store = new Store();
        var step = new RepresentationStep(store, [new CdepRepresentationSource(TimeSpan.Zero, TimeSpan.Zero)]);

        var result = await step.RunAsync(new Dictionary<string, GeographyReference> { ["RO"] = Geography() }, new FakeCdep(challenges: 99), DateTimeOffset.UtcNow, TestContext.Current.CancellationToken);

        Assert.Equal(DatasetStatus.Failed, result.Status);
        Assert.Contains(result.Issues, i => i.Severity == IssueSeverity.Error && i.Message.Contains("captcha", StringComparison.Ordinal));
        Assert.Empty(store.Files);
    }

    [Fact]
    public async Task A_constituency_page_that_cannot_be_read_fails_the_step_and_keeps_the_previous_file()
    {
        var store = new Store();
        store.Files["representation/RO.json"] = [1, 2, 3];
        var step = new RepresentationStep(store, [new CdepRepresentationSource(TimeSpan.Zero, TimeSpan.Zero)]);

        var result = await step.RunAsync(new Dictionary<string, GeographyReference> { ["RO"] = Geography() }, new FakeCdep(broken: true), DateTimeOffset.UtcNow, TestContext.Current.CancellationToken);

        Assert.Equal(DatasetStatus.Failed, result.Status);
        Assert.Contains(result.Issues, i => i.Severity == IssueSeverity.Error);
        Assert.Equal<byte[]>([1, 2, 3], store.Files["representation/RO.json"]);
    }

    [Fact]
    public async Task The_artifact_has_no_birth_date_age_address_photo_cv_declaration_or_sanction()
    {
        var store = new Store();
        var step = new RepresentationStep(store, [new CdepRepresentationSource(TimeSpan.Zero, TimeSpan.Zero)]);
        await step.RunAsync(new Dictionary<string, GeographyReference> { ["RO"] = Geography() }, new FakeCdep(), DateTimeOffset.UtcNow, TestContext.Current.CancellationToken);

        using var document = JsonDocument.Parse(store.Files["representation/RO.json"]);
        Assert.Empty(PersonalFields.In(document.RootElement));
        Assert.Empty(PersonalFields.InType(typeof(RepresentationArtifact)));
        Assert.Empty(PersonalFields.ValuesIn(document.RootElement));
    }

    [Fact]
    public void The_published_artifact_has_no_personal_details_and_each_county_has_members()
    {
        var path = Path.Combine(RepoPaths.PublishedData, "representation", "RO.json");
        if (!File.Exists(path))
        {
            return; // Not built yet in this checkout: the step test above covers the shape.
        }

        using var document = JsonDocument.Parse(File.ReadAllBytes(path));
        Assert.Empty(PersonalFields.In(document.RootElement));
        Assert.Empty(PersonalFields.ValuesIn(document.RootElement));
        var artifact = JsonSerializer.Deserialize<RepresentationArtifact>(document.RootElement.GetRawText(), Web)!;
        foreach (var legislature in artifact.Legislatures)
        {
            var counties = legislature.Constituencies.Where(c => c.PlaceId is not null).ToList();
            Assert.Equal(counties.Count, counties.Select(c => c.PlaceId).Distinct().Count());
            Assert.All(counties, c => Assert.NotEmpty(c.Members));
        }
    }

    private sealed class Store : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) => [];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }

    /// <summary>cdep.ro served from the committed page excerpts: every constituency page is Cluj's with the constituency's own name.</summary>
    private sealed class FakeCdep(bool broken = false, int challenges = 0) : IRawStore
    {
        private static readonly Dictionary<int, string> Headings = new()
        {
            [24] = "nr.24 - IAŞI",
            [42] = "nr.25 - ILFOV",
            [41] = "nr.42 - BUCUREŞTI",
            [43] = "pentru cetăţenii români cu domiciliul în afara ţării",
        };

        public List<string> Requests { get; } = [];

        public List<string> Written { get; } = [];

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            Requests.Add(url);
            var text = challenges-- > 0 ? "<html><h1>Firewall Captcha</h1>Security check<p>Captcha Result:</p></html>" : url switch
            {
                _ when url.Contains("senat.ro", StringComparison.Ordinal) =>
                    File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "senate", "senators-sample.html")),
                _ when url.Contains("structura2015.mp", StringComparison.Ordinal) =>
                    CdepParserTests.Sample("member-2024-group-sample.html") + CdepParserTests.Sample("member-2024-counters-sample.html"),
                _ when url.Contains("&cir=", StringComparison.Ordinal) && broken => throw new SourceUnavailableException(url, 503),
                _ when url.Contains("&cir=", StringComparison.Ordinal) =>
                    CdepParserTests.Sample("constituency-2024-cluj-sample.html")
                        .Replace("nr.13 - CLUJ", $"{Headings[int.Parse(url.Split("&cir=")[1].Split('&')[0], System.Globalization.CultureInfo.InvariantCulture)]}", StringComparison.Ordinal),
                _ => CdepParserTests.Sample("menu-2024-sample.html"),
            };
            var path = Path.Combine(Path.GetTempPath(), $"cdep-test-{Guid.NewGuid():N}.html");
            File.WriteAllText(path, text);
            File.WriteAllText(Path.ChangeExtension(path, ".json"), "{}");
            Written.Add(path);
            return Task.FromResult(new RawFile(url, path, "00", new DateTimeOffset(2026, 12, 4, 0, 0, 0, TimeSpan.Zero), false));
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }

    /// <summary>Words of a published property name or value that would be personal details (ADR-0048).</summary>
    private static class PersonalFields
    {
        private static readonly string[] Words =
            ["birth", "born", "age", "dob", "address", "photo", "picture", "image", "cv", "curriculum", "declaration", "declarations", "sanction", "sanctions", "email", "phone", "office"];

        private static IEnumerable<string> Tokens(string name) =>
            System.Text.RegularExpressions.Regex.Split(name, "(?<=[a-z0-9])(?=[A-Z])|[_\\- ]").Select(t => t.ToLowerInvariant());

        public static IReadOnlyList<string> In(JsonElement element, string path = "") => element.ValueKind switch
        {
            JsonValueKind.Object => [.. element.EnumerateObject().SelectMany(p =>
                (Tokens(p.Name).Any(Words.Contains) ? [$"{path}/{p.Name}"] : (IEnumerable<string>)[]).Concat(In(p.Value, $"{path}/{p.Name}")))],
            JsonValueKind.Array => [.. element.EnumerateArray().SelectMany(e => In(e, path))],
            _ => [],
        };

        public static List<string> InType(Type type, ISet<Type>? seen = null)
        {
            seen ??= new HashSet<Type>();
            if (!seen.Add(type))
            {
                return [];
            }

            var found = new List<string>();
            foreach (var property in type.GetProperties())
            {
                if (Tokens(property.Name).Any(Words.Contains))
                {
                    found.Add($"{type.Name}.{property.Name}");
                }

                var inner = property.PropertyType.IsGenericType ? property.PropertyType.GetGenericArguments()[0] : property.PropertyType;
                inner = Nullable.GetUnderlyingType(inner) ?? inner;
                if (inner.Namespace?.StartsWith("Locatrix.Domain", StringComparison.Ordinal) == true)
                {
                    found.AddRange(InType(inner, seen));
                }
            }

            return found;
        }

        /// <summary>Values that look like a date of birth or an age ("1985-01-18", "n. 18 ian. 1985", "42 de ani").</summary>
        public static IReadOnlyList<string> ValuesIn(JsonElement element) => element.ValueKind switch
        {
            JsonValueKind.Object => [.. element.EnumerateObject().Where(p => p.Name is not ("readOn" or "version" or "id" or "start" or "end" or "url")).SelectMany(p => ValuesIn(p.Value))],
            JsonValueKind.Array => [.. element.EnumerateArray().SelectMany(ValuesIn)],
            JsonValueKind.String when System.Text.RegularExpressions.Regex.IsMatch(element.GetString()!, @"\b(19[3-9]\d|200\d)\b|\d+ (de )?ani|\bn\. ") => [element.GetString()!],
            _ => [],
        };
    }
}
