using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// ADR-0038, 2026-12-14 amendment: a step records every file it published with its SHA-256, and the keep check of a kept
/// step re-hashes them: a yearly file cut short or deleted runs the step, an unchanged one keeps it.
/// </summary>
public class PublishedPartsTests
{
    private const string Observations = "datasets/x/observations.json";
    private const string Year2024 = "datasets/x/years/2024.json";
    private const string Year2025 = "datasets/x/years/2025.json";
    private static readonly DateTimeOffset Built = DateTimeOffset.Parse("2026-12-04T04:05:14Z", System.Globalization.CultureInfo.InvariantCulture);
    private static readonly FingerprintParts Parts = new("code-a", "geo-a");

    private readonly Dictionary<string, byte[]> _files = new(StringComparer.Ordinal)
    {
        [Observations] = Bytes("""{"datasetId":"x","parts":[{"path":"datasets/x/years/2024.json"},{"path":"datasets/x/years/2025.json"}]}"""),
        [Year2024] = Bytes("""{"datasetId":"x","observations":[["a","XF1",1]]}"""),
        [Year2025] = Bytes("""{"datasetId":"x","observations":[["a","XF1",2]]}"""),
    };

    private static string[] All => [Observations, Year2024, Year2025];

    [Fact]
    public void Hashing_records_each_published_file_by_path_and_leaves_out_a_missing_one()
    {
        var hasher = new PartHasher(_files.GetValueOrDefault);

        var recorded = hasher.Hash([Year2025, Observations, Year2024, "datasets/x/years/2026.json", Year2025], TestContext.Current.CancellationToken);

        Assert.Equal([Observations, Year2024, Year2025], recorded.Select(f => f.Path));
        Assert.Equal(Sha(_files[Year2024]), recorded[1].Sha256);
        Assert.Equal((4L, _files.Values.Sum(f => (long)f.Length)), (hasher.Files, hasher.Bytes));
    }

    [Fact]
    public void An_unchanged_part_passes_a_cut_or_missing_one_is_named()
    {
        var hasher = new PartHasher(_files.GetValueOrDefault);
        var ct = TestContext.Current.CancellationToken;
        var recorded = hasher.Hash(All, ct);

        Assert.Null(hasher.Problem(recorded, ct));

        _files[Year2024] = _files[Year2024][..10]; // cut short
        var cut = hasher.Problem(recorded, ct)!;
        Assert.Equal("published part changed since it was published (cut short or edited): datasets/x/years/2024.json (1 of 3 parts)", cut.Reason);
        Assert.Equal([Year2024], cut.Changed);

        _files.Remove(Year2025);
        var missing = hasher.Problem(recorded, ct)!;
        Assert.Equal("published part missing: datasets/x/years/2025.json (1 of 3 parts); 1 changed", missing.Reason);
        Assert.Equal([Year2024], missing.Changed);
    }

    [Fact]
    public async Task A_kept_step_keeps_only_while_its_recorded_parts_are_whole()
    {
        var ct = TestContext.Current.CancellationToken;
        var hasher = new PartHasher(_files.GetValueOrDefault);
        var owned = new PublishedParts(() => All, hasher);
        var previous = Step(StepFingerprint.Record(Parts, [], Built) with { Outputs = hasher.Hash(All, ct) });

        var unchanged = await Decide(previous, owned);
        Assert.NotNull(unchanged.Kept);
        Assert.Same(previous.Inputs!.Outputs, unchanged.Kept.Inputs!.Outputs);
        Assert.Null(unchanged.RunIssue);

        var whole = _files[Year2025];
        _files[Year2025] = whole[..^3];
        var cut = await Decide(previous, owned);
        Assert.Null(cut.Kept);
        Assert.StartsWith("published part changed since it was published (cut short or edited): datasets/x/years/2025.json", cut.Reason, StringComparison.Ordinal);
        Assert.Equal([Year2025], cut.Damaged);
        Assert.Equal((IssueSeverity.Info, PartHasher.ChangedCode), (cut.RunIssue!.Severity, cut.RunIssue.Code));

        _files[Year2025] = whole;
        _files.Remove(Year2024);
        var missing = await Decide(previous, owned);
        Assert.Null(missing.Kept);
        Assert.StartsWith("published part missing: datasets/x/years/2024.json", missing.Reason, StringComparison.Ordinal);
        Assert.Empty(missing.Damaged);
        Assert.NotNull(missing.RunIssue);
    }

    [Fact]
    public async Task A_step_recorded_before_the_part_hashes_is_kept_and_records_them()
    {
        var ct = TestContext.Current.CancellationToken;
        var hasher = new PartHasher(_files.GetValueOrDefault);
        var previous = Step(StepFingerprint.Record(Parts, [], Built));
        Assert.Null(previous.Inputs!.Outputs);

        var decision = await Decide(previous, new PublishedParts(() => All, hasher));

        Assert.Equal(All, decision.Kept!.Inputs!.Outputs!.Select(f => f.Path));
        Assert.Equal(previous.Inputs.Hash, decision.Kept.Inputs.Hash);

        // Without the closer look (a caller that gives none), the record stays as it was.
        var plain = await Decide(previous, null);
        Assert.Null(plain.Kept!.Inputs!.Outputs);
    }

    [Fact]
    public async Task The_part_check_comes_after_the_fingerprint_so_a_changed_step_reads_no_part()
    {
        var hasher = new PartHasher(_files.GetValueOrDefault);
        var previous = Step(StepFingerprint.Record(Parts, [], Built) with { Outputs = hasher.Hash(All, TestContext.Current.CancellationToken) });
        var before = hasher.Files;

        var decision = await Decide(previous, new PublishedParts(() => All, hasher), Parts with { Code = "code-b" });

        Assert.Equal("code changed", decision.Reason);
        Assert.Equal(before, hasher.Files);
    }

    private static Task<KeepDecision> Decide(BuildStepResult previous, PublishedParts? owned, FingerprintParts? parts = null) =>
        StepFingerprint.DecideAsync(previous, parts ?? Parts, new NoRaw(), [Observations], _ => true, Built.AddHours(1),
            TestContext.Current.CancellationToken, owned: owned);

    private static BuildStepResult Step(StepInputs inputs) =>
        new("x", "dataset", DatasetStatus.Published, Built, 5, 1, 1, []) { Inputs = inputs };

    private static byte[] Bytes(string text) => Encoding.UTF8.GetBytes(text);

    private static string Sha(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    private sealed class NoRaw : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) => Task.FromResult<RawFile?>(null);
    }
}
