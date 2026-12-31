using System.Diagnostics;
using System.Security.Cryptography;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Logos;

/// <summary>
/// The publishers' icons and logos (ADR-0085): one report step, <c>logos</c>, that looks for each source's icon and logo
/// (<see cref="LogoFinder"/>) and publishes the files it accepts as <c>logos/&lt;sha256:16&gt;.&lt;ext&gt;</c> (named by
/// their content: one file for the sources of one publisher), which the catalog's sources name
/// (<see cref="SourceInfo.Icon"/>, <see cref="SourceInfo.Logo"/>). An icon two sites serve is a stock one and is left
/// out (<see cref="WithoutStockIcons"/>). Files no source names any more are deleted. A
/// source whose search failed (no answer, an HTTP error) keeps its previous icon and logo, with a warning; one whose
/// pages hold none gets none, with an info line. Kept while the code, the sources' URLs and hints and the cached files
/// are unchanged (ADR-0038); a failed request is reported and does not make the next build try again (only <c>--refresh</c> or a changed input does).
/// </summary>
public sealed class LogosStep(IArtifactStore store) : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "logos";

    /// <summary>The published folder.</summary>
    public const string Folder = "logos";

    /// <summary>Info: what a source got, and from where.</summary>
    public const string FoundCode = "logo.found";

    /// <summary>Info: nothing usable on the source's pages, or no logo by the source file's choice.</summary>
    public const string NoneCode = "logo.none";

    /// <summary>Warning: a request failed, so the source may have a logo we could not read.</summary>
    public const string UnavailableCode = "logo.unavailable";

    /// <summary>
    /// How long one request may take, its repeats included: a logo never holds up a build for long. The slowest of the 258
    /// answers cached by 2026-12-31 took at most 7 s; an address that never answers costs this on every run.
    /// </summary>
    public static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(10);

    public string Id => StepId;

    /// <summary>Before the catalog is written (<see cref="PipelinePhase.CatalogTexts"/>), which carries the result.</summary>
    public PipelinePhase Phase => PipelinePhase.Content;

    public bool Active => true;

    /// <summary>Not checked by <c>build --changed</c>: nearly 200 requests over every publisher's site, for images that rarely change.</summary>
    public string? NotChecked => "a publisher's icon and logo rarely change, and looking for new ones asks every publisher's site.";

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var previous = Previous(context.Previous);
        foreach (var (id, images) in previous)
        {
            context.SourceImages[id] = images;
        }

        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        var sources = ArtifactPublisher.Sources;
        var files = FilesOf(previous);
        var owned = new PublishedParts(() => FilesOf(context.SourceImages), context.PartHasher);
        var (kept, reason, runIssue) = await context.Executor.KeepAsync(StepId, Fingerprint(sources), files, ct, owned: owned);
        if (kept)
        {
            return;
        }

        context.Logger.LogInformation("Looking for the publishers' icons and logos ({Reason})", reason);
        // Not StepExecutor.KeepOrRunAsync: it records no fingerprint after a failed request, so a source whose site does not
        // answer would make every plain build search again. Here a failed fetch is reported (logo.unavailable) and the
        // fingerprint is recorded all the same; the failed URL is not among the recorded source files, so only --refresh
        // (which the keep check reads as "not in the cache") or a changed input (code, source list, URL, hint) tries again.
        using var requests = RawRequestLog.Begin(refresh: context.Freshness?.Refreshes(StepId) == true);
        var issues = new IssueLog();
        if (runIssue is not null)
        {
            issues.Info(runIssue.Code, runIssue.Message);
        }

        var timer = Stopwatch.StartNew();
        BuildStepResult? result = null;
        var ran = await StepExecutor.TryAsync(issues, async () =>
        {
            var found = await RunAsync(new LogoFinder(context.Raw, RequestTimeout), sources, previous, issues, context.BuildTime, ct);
            context.SourceImages.Clear();
            foreach (var (id, images) in found.Images)
            {
                context.SourceImages[id] = images;
            }

            result = found.Step;
        }, ex => context.Logger.LogError(ex, "The logos step failed."), ct);
        if (!ran)
        {
            result = StepExecutor.Step(StepId, StepId, issues, context.BuildTime, timer, 0, 0);
        }

        if (runIssue is not null && !result!.Issues.Any(i => i.Code == runIssue.Code))
        {
            result = result with { Issues = [.. result.Issues, runIssue] };
        }

        var recorded = Recorded(result!, Fingerprint(sources), requests.Log, context.BuildTime, () => owned.Hasher.Hash(owned.Paths(), ct));
        context.Steps.Add(StepExecutor.WithFreshness(recorded, context.Freshness));
    }

    /// <summary>
    /// A step that ran, with its fingerprint (ADR-0038) when it published, failed requests or not: the recorded source files
    /// are the requests that got a file. A failed step records none.
    /// </summary>
    public static BuildStepResult Recorded(BuildStepResult step, FingerprintParts parts, RawRequestLog requests, DateTimeOffset buildTime, Func<IReadOnlyList<OutputFile>> outputs)
    {
        ArgumentNullException.ThrowIfNull(step);
        ArgumentNullException.ThrowIfNull(requests);
        ArgumentNullException.ThrowIfNull(outputs);
        return step.Status is DatasetStatus.Published or DatasetStatus.Partial
            ? step with
            {
                Inputs = StepFingerprint.Record(parts, [.. requests.Requests, .. requests.Shared], buildTime) with { Outputs = outputs() },
                KeptSince = null,
            }
            : step;
    }

    private static IReadOnlyList<string> FilesOf(IReadOnlyDictionary<string, SourceImages> images) =>
        [.. images.Values.SelectMany(i => new[] { i.Icon, i.Logo }).OfType<string>().Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)];

    /// <summary>What the files are made from (ADR-0038): the code and each source's URL and logo hint.</summary>
    public static FingerprintParts Fingerprint(IReadOnlyList<SourceInfo> sources)
    {
        ArgumentNullException.ThrowIfNull(sources);
        return new FingerprintParts(StepCode.HashOf(typeof(LogosStep)), "")
        {
            Spec = string.Join("\n", sources.Select(s => $"{s.Id} {s.Url} {s.LogoHint?.From} {s.LogoHint?.Image} {s.LogoHint?.None is not null}")),
        };
    }

    /// <summary>Searches every source, writes the accepted files, deletes those no source names; the report entry and the result.</summary>
    public async Task<(BuildStepResult Step, IReadOnlyDictionary<string, SourceImages> Images)> RunAsync(
        LogoFinder finder, IReadOnlyList<SourceInfo> sources, IReadOnlyDictionary<string, SourceImages> previous, IssueLog issues,
        DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(finder);
        ArgumentNullException.ThrowIfNull(sources);
        ArgumentNullException.ThrowIfNull(previous);
        ArgumentNullException.ThrowIfNull(issues);
        var timer = Stopwatch.StartNew();
        var images = new Dictionary<string, SourceImages>(StringComparer.Ordinal);
        var searches = new List<(SourceInfo Source, LogoSearch Search)>();
        foreach (var source in sources)
        {
            ct.ThrowIfCancellationRequested();
            if (source.LogoHint?.None is { } why)
            {
                issues.Info(NoneCode, $"{source.Id}: no logo, by the source file: {why}", source.Id);
                continue;
            }

            searches.Add((source, await finder.FindAsync(source, ct)));
        }

        foreach (var (source, search) in WithoutStockIcons(searches))
        {
            var found = new SourceImages(Write(search.Icon), Write(search.Logo), search.Logo?.Light == true);
            if (search.Failed && previous.TryGetValue(source.Id, out var kept))
            {
                found = new SourceImages(found.Icon ?? kept.Icon, found.Logo ?? kept.Logo, found.Logo is null ? kept.LogoLight : found.LogoLight);
            }

            Report(source, search, found, issues);
            if (found.Icon is not null || found.Logo is not null)
            {
                images[source.Id] = found;
            }
        }

        var named = images.Values.SelectMany(i => new[] { i.Icon, i.Logo }).OfType<string>().ToHashSet(StringComparer.Ordinal);
        foreach (var stale in store.List(Folder).Where(p => !named.Contains(p)))
        {
            store.Delete(stale);
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        var step = new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, sources.Count, images.Count, issues.Issues);
        return (step, images);
    }

    /// <summary>
    /// The searches without stock icons: an icon whose bytes two or more sites serve is a content system's or a template's
    /// own (the Joomla mark of two operators' templates, 2026-12-11), not either publisher's; the search notes why.
    /// </summary>
    public static IEnumerable<(SourceInfo Source, LogoSearch Search)> WithoutStockIcons(IReadOnlyList<(SourceInfo Source, LogoSearch Search)> searches)
    {
        ArgumentNullException.ThrowIfNull(searches);
        var hostsOf = searches.Where(s => s.Search.Icon is not null)
            .GroupBy(s => PathOf(s.Search.Icon!), StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Select(s => new Uri(s.Search.Icon!.Url).Host).Distinct(StringComparer.OrdinalIgnoreCase).Order(StringComparer.Ordinal).ToList(), StringComparer.Ordinal);
        foreach (var (source, search) in searches)
        {
            if (search.Icon is { } icon && hostsOf[PathOf(icon)] is { Count: > 1 } hosts)
            {
                yield return (source, search with
                {
                    Icon = null,
                    Notes = [.. search.Notes, $"{icon.Url} ({icon.Where}): the same file as on {string.Join(", ", hosts)}, a stock icon"],
                });
            }
            else
            {
                yield return (source, search);
            }
        }
    }

    /// <summary>The published path of an image's bytes.</summary>
    public static string PathOf(FoundImage image)
    {
        ArgumentNullException.ThrowIfNull(image);
        return $"{Folder}/{Convert.ToHexStringLower(SHA256.HashData(image.Bytes))[..16]}.{image.Info.Extension}";
    }

    /// <summary>The previous catalog's icons and logos whose files are still published.</summary>
    private Dictionary<string, SourceImages> Previous(PublishedCatalog? catalog)
    {
        var images = new Dictionary<string, SourceImages>(StringComparer.Ordinal);
        foreach (var source in catalog?.Sources ?? [])
        {
            var icon = source.Icon is { } i && store.Exists(i) ? i : null;
            var logo = source.Logo is { } l && store.Exists(l) ? l : null;
            if (icon is not null || logo is not null)
            {
                images[source.Id] = new SourceImages(icon, logo, logo is not null && source.LogoLight == true);
            }
        }

        return images;
    }

    private string? Write(FoundImage? image)
    {
        if (image is null)
        {
            return null;
        }

        var path = PathOf(image);
        if (!store.Exists(path))
        {
            store.Write(path, image.Bytes);
        }

        return path;
    }

    private static void Report(SourceInfo source, LogoSearch search, SourceImages found, IssueLog issues)
    {
        var refused = search.Notes.Count == 0 ? "" : $" Not used: {string.Join("; ", search.Notes.Take(4))}{(search.Notes.Count > 4 ? $"; and {search.Notes.Count - 4} more" : "")}.";
        if (search.Icon is null && search.Logo is null)
        {
            var kept = found.Icon is not null || found.Logo is not null ? " The previous icon and logo are kept." : "";
            if (search.Failed)
            {
                issues.Warning(UnavailableCode, $"{source.Id}: no icon or logo could be read.{kept}{refused}", source.Id);
            }
            else
            {
                issues.Info(NoneCode, $"{source.Id}: no usable icon or logo found.{refused}", source.Id);
            }

            return;
        }

        var parts = new[] { Describe("icon", search.Icon, found.Icon), Describe("logo", search.Logo, found.Logo) };
        issues.Info(FoundCode, $"{source.Id}: {string.Join("; ", parts)}.{refused}", source.Id);
    }

    private static string Describe(string what, FoundImage? image, string? path) =>
        image is not null ? $"{what} {path} ({image.Info.Describe()}{(image.Light ? ", light outline: drawn on a dark plate" : "")}, {image.Where}: {image.Url})"
        : path is not null ? $"{what} {path} kept from the previous build"
        : $"no {what}";
}
