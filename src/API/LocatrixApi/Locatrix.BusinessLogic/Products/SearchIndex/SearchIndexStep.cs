using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Pipeline.Steps;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Search;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.SearchIndex;

/// <summary>
/// The search index of overlay features (ADR-0075): one report step, <c>search-index</c>, that reads every published
/// point overlay of each country and writes the named features (id, name, position, place) to
/// <c>search/&lt;CC&gt;/features.json</c>, which the catalog's country entry names (<see cref="CountryInfo.SearchIndex"/>).
/// A dependent of the overlays (ADR-0034); kept when their versions, the pack's left-out list and the code are unchanged
/// (ADR-0038); unchanged content keeps its version. Left out, each with an info line: a layer the pack names
/// (<see cref="ICountryPack.SearchIndexLeftOut"/>), a layer without distinctive names, features named by the
/// placeholder for "no name". A tiled point layer with names is left out with a warning: its GeoJSON may hold only an
/// overview. No country or overlay is named here.
/// </summary>
public sealed class SearchIndexStep : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "search-index";

    /// <summary>Past this many gzipped bytes the file should be split per overlay (a warning).</summary>
    public const long SplitGzipBytes = 1536L * 1024;

    /// <summary>Info: one layer's counts, or why it is left out.</summary>
    public const string LayerCode = "search.layer";

    /// <summary>Info: the file's size, raw and gzipped.</summary>
    public const string SizeCode = "search.size";

    /// <summary>Warning: a point layer that is not indexed though it might be (tiled, not published, unreadable, an unknown left-out id).</summary>
    public const string SkippedCode = "search.skipped";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly IArtifactStore _store;
    private readonly IReadOnlyList<ICountryPack> _countries;

    public SearchIndexStep(IArtifactStore store, IEnumerable<ICountryPack> countries)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _countries = [.. countries];
    }

    string IPipelineStep.Id => StepId;

    /// <summary>With the other products found by the build, after the overlays are carried over.</summary>
    public PipelinePhase Phase => PipelinePhase.Links;

    public bool Active => _countries.Count > 0;

    /// <summary>The published path of a country's index, relative to the data root.</summary>
    public static string FileOf(string countryCode) => $"search/{countryCode}/features.json";

    /// <summary>The files a kept step must still find: one per country (a country without one reruns the cheap step).</summary>
    public IReadOnlyList<string> Files => [.. _countries.Select(c => FileOf(c.Code))];

    /// <summary>The overlays (ADR-0034): <c>--only &lt;overlay&gt;</c> reruns the step.</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps)
    {
        ArgumentNullException.ThrowIfNull(steps);
        return steps.OfType<OverlayStep>().Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
    }

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        var overlays = context.Overlays.ToList();
        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(overlays), Files, ReadsSources: false,
            reason => context.Logger.LogInformation("Indexing the overlays' named features ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The search index step failed."),
            (_, token) => Task.FromResult(Run(overlays, context.BuildTime, token))), ct);
    }

    /// <summary>The country's search index (ADR-0075) when one is published.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return _countries.Any(c => c.Code == country.Code) && publisher.Exists(FileOf(country.Code))
            ? country with { SearchIndex = FileOf(country.Code) }
            : country;
    }

    /// <summary>What the files are made from (ADR-0038): the code, each pack's left-out list, the point overlays' versions.</summary>
    public FingerprintParts Fingerprint(IReadOnlyList<OverlayInfo> overlays)
    {
        ArgumentNullException.ThrowIfNull(overlays);
        var leftOut = _countries.SelectMany(c => c.SearchIndexLeftOut.Keys.Select(id => $"{c.Code}/{id}")).Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(SearchIndexStep)), "")
        {
            Spec = string.Join(" ", leftOut),
            Other = overlays.Where(IsPoint).ToDictionary(o => o.Id, o => $"{o.Version} {o.Status} {o.Tiles is not null}", StringComparer.Ordinal),
        };
    }

    /// <summary>Indexes each country's point overlays and writes its file unless its content is unchanged.</summary>
    public BuildStepResult Run(IReadOnlyList<OverlayInfo> overlays, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(overlays);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        int read = 0, indexed = 0;
        foreach (var pack in _countries)
        {
            var points = overlays.Where(o => o.CountryCode == pack.Code && IsPoint(o)).OrderBy(o => o.Id, StringComparer.Ordinal).ToList();
            foreach (var unknown in pack.SearchIndexLeftOut.Keys.Where(id => points.All(o => o.Id != id)).Order(StringComparer.Ordinal))
            {
                issues.Warning(SkippedCode, $"{pack.Code}: the pack leaves out '{unknown}', which is not a published point overlay.", pack.Code);
            }

            var layers = new List<(OverlayInfo Overlay, SearchIndexLayer Layer)>();
            foreach (var overlay in points)
            {
                ct.ThrowIfCancellationRequested();
                if (Layer(pack, overlay, issues) is { } layer)
                {
                    read += layer.Read;
                    indexed += layer.Layer.Features.Count;
                    layers.Add((overlay, layer.Layer));
                }
            }

            Write(pack.Code, layers, buildTime, issues);
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, read, indexed, issues.Issues);
    }

    /// <summary>The credits of the indexed overlays (ADR-0025): their sources, and each layer's own licence.</summary>
    public static ArtifactCredits Credits(IReadOnlyList<OverlayInfo> overlays, IReadOnlyList<SourceInfo> registry, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(overlays);
        ArgumentNullException.ThrowIfNull(registry);
        ArgumentNullException.ThrowIfNull(issues);
        var contents = new List<CreditContent>();
        foreach (var overlay in overlays)
        {
            foreach (var unknown in overlay.SourceIds.Where(id => registry.All(s => s.Id != id)))
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown, $"{overlay.Id} names the source '{unknown}', which is not in the source registry: the search index's credits cannot list it.");
            }

            var licence = overlay.Licence is { } l ? new LicenceRef(l.Id, l.Name, l.Url) : null;
            contents.Add(new CreditContent("overlay", overlay.Id, overlay.Title, licence, [.. overlay.SourceIds.Where(id => registry.Any(s => s.Id == id))], null));
        }

        var sources = contents.SelectMany(c => c.Sources).Distinct(StringComparer.Ordinal).Select(id => registry.First(s => s.Id == id)).ToList();
        // A share-alike layer (ODbL for OpenStreetMap, ADR-0018) makes the index a derivative database under its licence.
        var own = contents.Select(c => c.Licence).OfType<LicenceRef>().DistinctBy(l => l.Id).ToList();
        if (own.Count > 1)
        {
            issues.Info(LayerCode, $"The indexed layers have {own.Count} own licences ({string.Join(", ", own.Select(l => l.Id))}): the index names none, each layer's credits entry names its own, and its entries stay under it.");
        }

        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            own.Count == 1 ? own[0] : null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            contents,
            PublishedCredits.Disclaimer);
    }

    /// <summary>The first 8 hex digits of the SHA-256 of an index without its version.</summary>
    public static string ContentHash(SearchIndexArtifact artifact)
    {
        ArgumentNullException.ThrowIfNull(artifact);
        return Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = "" }, Json)))[..8];
    }

    /// <summary>The gzipped size of a file's bytes (what a web server sends).</summary>
    public static long GzipSize(byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        using var buffer = new MemoryStream();
        using (var gzip = new GZipStream(buffer, CompressionLevel.Optimal, leaveOpen: true))
        {
            gzip.Write(bytes);
        }

        return buffer.Length;
    }

    private static bool IsPoint(OverlayInfo overlay) => overlay.Geometry == OverlayGeometry.Point;

    private (SearchIndexLayer Layer, int Read)? Layer(ICountryPack pack, OverlayInfo overlay, IssueLog issues)
    {
        if (pack.SearchIndexLeftOut.TryGetValue(overlay.Id, out var why))
        {
            issues.Info(LayerCode, $"{overlay.Id}: left out by the country pack. {why}", overlay.Id);
            return null;
        }

        if (_store.Read(overlay.Path) is not { } bytes)
        {
            issues.Warning(SkippedCode, $"{overlay.Id}: its file {overlay.Path} is not published; not indexed.", overlay.Id);
            return null;
        }

        SearchIndexLayerRead layer;
        try
        {
            layer = SearchIndexReader.Read(bytes);
        }
        catch (Exception ex) when (ex is JsonException or InvalidDataException or InvalidOperationException or KeyNotFoundException)
        {
            issues.Warning(SkippedCode, $"{overlay.Id}: {overlay.Path} could not be read ({ex.Message}); not indexed.", overlay.Id);
            return null;
        }

        var total = layer.Features.Count + layer.Placeholders + layer.Unusable;
        if (!layer.Distinctive)
        {
            issues.Info(LayerCode, string.Create(CultureInfo.InvariantCulture,
                $"{overlay.Id}: {layer.DistinctNames} different names for {layer.Features.Count:N0} named features of {total:N0}: no names to search by; not indexed."), overlay.Id);
            return null;
        }

        if (overlay.Tiles is not null)
        {
            issues.Warning(SkippedCode, $"{overlay.Id}: a tiled point layer with names; its GeoJSON may hold only an overview, so it is not indexed.", overlay.Id);
            return null;
        }

        issues.Info(LayerCode, string.Create(CultureInfo.InvariantCulture,
            $"{overlay.Id}: {layer.Features.Count:N0} of {total:N0} features indexed ({layer.DistinctNames:N0} different names); {layer.Placeholders:N0} without a name and {layer.Unusable:N0} without an id or point left out."),
            overlay.Id);
        return (new SearchIndexLayer(overlay.Id, overlay.Version, layer.Features), total);
    }

    private void Write(string countryCode, List<(OverlayInfo Overlay, SearchIndexLayer Layer)> layers, DateTimeOffset buildTime, IssueLog issues)
    {
        var path = FileOf(countryCode);
        if (layers.Count == 0)
        {
            issues.Info(LayerCode, $"{countryCode}: no point overlay has names to index; the country has no search index.", countryCode);
            if (_store.Exists(path))
            {
                _store.Delete(path);
            }

            return;
        }

        var credits = Credits([.. layers.Select(l => l.Overlay)], ArtifactPublisher.Sources, issues);
        var artifact = new SearchIndexArtifact(SearchIndexArtifact.CurrentSchemaVersion, "", countryCode, [.. layers.Select(l => l.Layer)], credits);
        var hash = ContentHash(artifact);
        var bytes = _store.Read(path);
        if (bytes is null || Parse(bytes) is not { } stored || ContentHash(stored) != hash)
        {
            bytes = JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = string.Create(CultureInfo.InvariantCulture, $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}") }, Json);
            _store.Write(path, bytes);
        }

        var gzipped = GzipSize(bytes);
        issues.Info(SizeCode, string.Create(CultureInfo.InvariantCulture,
            $"{path}: {layers.Sum(l => l.Layer.Features.Count):N0} features of {layers.Count} layers, {bytes.Length:N0} bytes, {gzipped:N0} gzipped."), countryCode);
        if (gzipped > SplitGzipBytes)
        {
            issues.Warning(SizeCode, string.Create(CultureInfo.InvariantCulture,
                $"{path} is {gzipped:N0} bytes gzipped, above {SplitGzipBytes:N0}: it should be split per overlay."), countryCode);
        }
    }

    private static SearchIndexArtifact? Parse(byte[] bytes)
    {
        try
        {
            return JsonSerializer.Deserialize<SearchIndexArtifact>(bytes, Json);
        }
        catch (JsonException)
        {
            return null; // An unreadable old file is replaced.
        }
    }
}
