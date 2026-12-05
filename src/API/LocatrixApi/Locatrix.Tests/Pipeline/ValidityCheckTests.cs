using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Overlays.FloodZones;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Pipeline;

/// <summary>The "valid until" issue of a step (flood areas, 2027-02-24): warning within 60 days, error after the date.</summary>
public class ValidityCheckTests
{
    private static readonly DateOnly Today = new(2026, 12, 4);

    private static SourceValidity Until(int days) => new(Today.AddDays(days), "The flood areas");

    [Fact]
    public void Far_from_the_date_there_is_no_issue()
    {
        Assert.Null(ValidityCheck.Evaluate(Until(ValidityCheck.WarnDays + 1), Today));
    }

    [Theory]
    [InlineData(ValidityCheck.WarnDays)]
    [InlineData(1)]
    [InlineData(0)]
    public void Near_or_on_the_date_is_a_warning(int days)
    {
        var issue = ValidityCheck.Evaluate(Until(days), Today)!;

        Assert.Equal((IssueSeverity.Warning, ValidityCheck.Expiring), (issue.Severity, issue.Code));
        Assert.Contains($"in {days} days", issue.Message);
    }

    [Fact]
    public void The_day_after_the_date_is_an_error()
    {
        var issue = ValidityCheck.Evaluate(Until(-1), Today)!;

        Assert.Equal((IssueSeverity.Error, ValidityCheck.Expired), (issue.Severity, issue.Code));
        Assert.Contains("2026-12-03", issue.Message);
    }

    [Fact]
    public void Apply_replaces_the_old_validity_issue_and_keeps_the_others()
    {
        var other = new BuildIssue(IssueSeverity.Info, "overlay.groups", "x");
        var old = new BuildIssue(IssueSeverity.Warning, ValidityCheck.Expiring, "old");
        var step = new BuildStepResult("flood", "overlay", DatasetStatus.Published, DateTimeOffset.UnixEpoch, 1, 1, 1, [other, old]);

        var now = ValidityCheck.Apply(step, Until(-5), Today);

        Assert.Equal([other.Code, ValidityCheck.Expired], now.Issues.Select(i => i.Code));
        Assert.Equal(DatasetStatus.Published, now.Status);
        Assert.Same(now, ValidityCheck.Apply(now, Until(-5), Today));
        Assert.Equal([other], ValidityCheck.Apply(now, Until(400), Today).Issues);
        Assert.Same(step, ValidityCheck.Apply(step, null, Today));
    }

    [Fact]
    public void An_unknown_validity_replaces_an_expiring_warning_and_keeps_an_expired_error()
    {
        var other = new BuildIssue(IssueSeverity.Info, "overlay.groups", "x");
        var expiring = new BuildIssue(IssueSeverity.Warning, ValidityCheck.Expiring, "old");
        var step = new BuildStepResult("flood", "overlay", DatasetStatus.Published, DateTimeOffset.UnixEpoch, 1, 1, 1, [other, expiring]);

        var unknown = ValidityCheck.ApplyUnknown(step, "analysis not cached");

        Assert.Equal([other.Code, ValidityCheck.Unknown], unknown.Issues.Select(i => i.Code));
        Assert.Equal(IssueSeverity.Warning, unknown.Issues[1].Severity);
        Assert.Contains("analysis not cached", unknown.Issues[1].Message);
        Assert.Same(unknown, ValidityCheck.ApplyUnknown(unknown, "analysis not cached"));
        Assert.Equal([other.Code, ValidityCheck.Expired], ValidityCheck.Apply(unknown, Until(-5), Today).Issues.Select(i => i.Code));

        var expired = ValidityCheck.Apply(step, Until(-5), Today);
        Assert.Equal([other.Code, ValidityCheck.Expired, ValidityCheck.Unknown], ValidityCheck.ApplyUnknown(expired, "x").Issues.Select(i => i.Code));
    }

    // The flood check reads the raw and compute caches only (no download, no analysis); what it cannot read is a reason.

    [Fact]
    public async Task The_flood_check_without_its_package_in_the_raw_cache_throws_with_the_reason()
    {
        var ct = TestContext.Current.CancellationToken;
        using var analysis = new FloodZoneAnalysis(new UatBoundaryBuilder(new FloodCache(null)), NullLogger<FloodZoneAnalysis>.Instance);
        var validity = new FloodValidity(analysis, new NoComputed());

        var error = await Assert.ThrowsAsync<InvalidDataException>(() => validity.ValidUntilAsync(new FloodCache(null), TestGeography.Create(), ct));

        Assert.Contains("not in the raw cache", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_flood_check_without_its_analysis_in_the_compute_cache_throws_with_the_reason()
    {
        var ct = TestContext.Current.CancellationToken;
        var package = Path.GetTempFileName();
        try
        {
            await File.WriteAllTextAsync(package,
                "{\"success\":true,\"result\":{\"name\":\"" + FloodZonesSource.Package + "\",\"title\":\"Zone\",\"license_id\":\"CC-BY-4.0\"," +
                "\"metadata_modified\":\"2025-01-01\",\"resources\":[{\"name\":\"zone\",\"format\":\"ZIP\"," +
                "\"url\":\"https://data.gov.ro/zone.gdb.zip\",\"last_modified\":\"2025-01-01\"}]}}", ct);
            var raw = new FloodCache(package);
            using var analysis = new FloodZoneAnalysis(new UatBoundaryBuilder(raw), NullLogger<FloodZoneAnalysis>.Instance);

            var error = await Assert.ThrowsAsync<InvalidDataException>(
                () => new FloodValidity(analysis, new NoComputed()).ValidUntilAsync(raw, TestGeography.Create(), ct));

            Assert.Contains("not in the compute cache", error.Message, StringComparison.Ordinal);
            // Without a compute cache at all there is nothing to check: no validity, no error.
            Assert.Null(await new FloodValidity(analysis).ValidUntilAsync(raw, TestGeography.Create(), ct));
        }
        finally
        {
            File.Delete(package);
        }
    }

    /// <summary>A raw cache holding one file for every URL (or nothing), that never downloads.</summary>
    private sealed class FloodCache(string? path) : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => throw new InvalidOperationException("No download in a test.");

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new InvalidOperationException("No download in a test.");

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
            Task.FromResult(path is null ? null : new RawFile(url, path, "sha", DateTimeOffset.UnixEpoch, true));
    }

    private sealed class NoComputed : IComputeCache
    {
        public Stream? OpenRead(string area, string key) => null;

        public void Write(string area, string key, Action<Stream> write) => throw new InvalidOperationException("No analysis in a test.");
    }
}
