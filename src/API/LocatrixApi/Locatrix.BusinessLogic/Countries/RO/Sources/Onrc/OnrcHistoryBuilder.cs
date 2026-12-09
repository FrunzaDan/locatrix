using System.Diagnostics;
using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>
/// Builds one dataset of ONRC's snapshot history (wave 24, agent H): firms removed per year (<c>ro-onrc-closures</c>) and
/// firms not removed at each yearly snapshot (<c>ro-onrc-register-stock</c>), from the snapshot packages of organisation
/// <c>onrc</c> on data.gov.ro that stand for each 1 January (<see cref="OnrcHistory.Choose"/>) and the newest one.
/// Licences per package (CKAN <c>license_id</c>, checked on every build): "uk-ogl" (Open Government Licence Romania 1.0,
/// https://data.gov.ro/pages/licence, packages up to 2020-05: source <c>onrc-firms-ogl</c>) and "CC-BY-4.0" (Creative
/// Commons Attribution 4.0, https://creativecommons.org/licenses/by/4.0/, since 2020-08: source <c>onrc-firms</c>); both
/// allow commercial use with attribution; any other licence fails the step. Representatives' files are never downloaded.
/// Each package is reduced once to an <see cref="OnrcSnapshotTable"/> and cached on disk by its files' SHA-256 values
/// (ADR-0049, one cache area per 1 January), so a new monthly package reads only itself again.
/// </summary>
public sealed class OnrcHistoryBuilder(OnrcHistoryDataset dataset, IComputeCache? cache = null) : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public const string OglSourceId = "onrc-firms-ogl";
    public const string CacheArea = "ro-onrc-history";

    private static readonly RunMemo<OnrcHistoryResult> Memo = new();

    /// <summary>The files whose code decides a reduction.</summary>
    private static readonly string CodeHash = StepCode.Hash(["Locatrix.BusinessLogic/Countries/RO/Sources/Onrc/", "Locatrix.BusinessLogic/Countries/RO/Geography/"]);

    public string DatasetId => dataset.Id;

    public IReadOnlyCollection<string> IndicatorIds => [.. dataset.Indicators.Select(i => i.Id)];

    public DatasetChecks Checks
    {
        get
        {
            var summed = dataset.SummedIds;
            return new DatasetChecks(
                dataset.Id,
                [
                    // As the other ONRC datasets: counties hold the firms of no UAT (information), regions sum counties exactly.
                    new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Nuts2, summed, null, IssueSeverity.Error),
                    new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, summed, null, IssueSeverity.Info),
                    new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, summed, null, IssueSeverity.Info),
                ],
                [new RangeCheck([.. summed], 0, null, null, IssueSeverity.Error)],
                [
                    new CoverageCheck(GeoLevels.Lau, 3000, summed, null, IssueSeverity.Error),
                    new CoverageCheck(GeoLevels.Nuts3, 42, summed, null, IssueSeverity.Error),
                    new CoverageCheck(GeoLevels.Country, 1, summed, null, IssueSeverity.Error),
                ],
                [],
                dataset.Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));
        }
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var packages = await ckan.PackageSearchAsync("*:*", "organization:onrc", 200, ct);
        var choices = OnrcHistory.Choose(packages);
        var downloads = new List<(OnrcSnapshotChoice Choice, IReadOnlyList<RawFile> Files, string Licence)>();
        foreach (var choice in choices)
        {
            var licence = LicenceOf(choice.Package);
            var files = new List<RawFile>();
            foreach (var resource in Resources(choice))
            {
                files.Add(await Fetch(context, choice, resource, ct));
            }

            downloads.Add((choice, files, licence));
        }

        var key = ReducedCache.Key(CodeHash, downloads.SelectMany(d => d.Files.Select(f => f.Sha256).Append(d.Choice.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))));
        var result = await Memo.GetAsync(key, context.Issues, async (log, token) =>
        {
            var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, token);
            return Compute(downloads, () => new OnrcPlacer(context.Geography, localities), log);
        }, ct);
        context.RowsRead = (int)Math.Min(int.MaxValue, result.RowsRead);
        var sources = new List<string>();
        if (downloads.Any(d => d.Licence == SourceRegistry.CkanOglRou10))
        {
            sources.Add(OglSourceId);
        }

        if (downloads.Any(d => d.Licence == SourceRegistry.CkanCcBy40))
        {
            sources.Add(OnrcDatasetBuilder.SourceId);
        }

        sources.Add(SirutaRegister.Source.Id);
        var notes = new List<string> { OnrcHistoryDatasets.SnapshotNote(result.Snapshots) };
        if (dataset.IsClosures)
        {
            notes.Add(OnrcHistoryDatasets.IntervalNote(result.Intervals));
        }

        notes.Add("Licences differ by package on data.gov.ro and are read per package: OGL-ROU-1.0 up to May 2020 (https://data.gov.ro/pages/licence; \"Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0\") and CC BY 4.0 since August 2020 (https://creativecommons.org/licenses/by/4.0/). Commercial use is allowed under both.");
        notes.AddRange(dataset.Notes);
        var newest = downloads[^1];
        var draft = new DatasetDraft(
            dataset.Id, dataset.Title, dataset.Description, Categories.Economy, dataset.Tags, sources, TemporalResolution.Annual,
            "Yearly (a year is added once ONRC publishes a package of the next January; the current year's firms not removed follow the newest package)",
            dataset.Indicators, [.. downloads.SelectMany(d => d.Files.Select(f => f.Url))], downloads.SelectMany(d => d.Files).Max(f => f.RetrievedAt),
            newest.Choice.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), notes);
        return new DatasetBuildOutput(draft, OnrcHistoryDatasets.Observations(dataset, result, context.Geography));
    }

    /// <summary>The CKAN licence of a package, which must be one of the two the source was verified under.</summary>
    public static string LicenceOf(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        return package.LicenseId switch
        {
            SourceRegistry.CkanCcBy40 => SourceRegistry.CkanCcBy40,
            SourceRegistry.CkanOglRou10 => SourceRegistry.CkanOglRou10,
            _ => throw new InvalidDataException($"The licence of ONRC package {package.Name} is '{package.LicenseId ?? "none"}', neither {SourceRegistry.CkanCcBy40} nor {SourceRegistry.CkanOglRou10}; check it before publishing."),
        };
    }

    /// <summary>The resources read of a chosen package: <c>OD_FIRME</c> and <c>OD_STARE_FIRMA</c>, or every removed / not-removed file.</summary>
    public static IReadOnlyList<CkanResource> Resources(OnrcSnapshotChoice choice)
    {
        ArgumentNullException.ThrowIfNull(choice);
        var resources = choice.OpenData
            ? [.. choice.Package.Resources.Where(r => OnrcHistory.IsResource(r, "OD_FIRME")).Take(1), .. choice.Package.Resources.Where(r => OnrcHistory.IsResource(r, "OD_STARE_FIRMA")).Take(1)]
            : choice.Package.Resources.Where(r => OnrcHistoryFiles.KindOf(r.Url) is not null).ToList();
        if (resources.Any(r => (r.Name ?? "").Contains("REPREZENTANTI", StringComparison.OrdinalIgnoreCase) || r.Url.Contains("reprezentanti", StringComparison.OrdinalIgnoreCase)))
        {
            throw new InvalidOperationException("The representatives' files are never downloaded (Research 13).");
        }

        return resources;
    }

    private static async Task<RawFile> Fetch(BuildContext context, OnrcSnapshotChoice choice, CkanResource resource, CancellationToken ct)
    {
        var sourceId = LicenceOf(choice.Package) == SourceRegistry.CkanOglRou10 ? OglSourceId : OnrcDatasetBuilder.SourceId;
        var file = await context.Raw.GetAsync(sourceId, resource.Url, ct);
        if (choice.OpenData && !OnrcDatasetBuilder.EndsWithNewline(file.Path))
        {
            throw new InvalidDataException(string.Create(CultureInfo.InvariantCulture,
                $"ONRC {resource.Name} ({choice.Package.Name}) does not end with a line break after {new FileInfo(file.Path).Length:N0} bytes: the download was cut short. Run the build again with --refresh."));
        }

        return file;
    }

    /// <summary>Reduces (or reads from the disk cache) every chosen snapshot, then counts closures and stock.</summary>
    private OnrcHistoryResult Compute(List<(OnrcSnapshotChoice Choice, IReadOnlyList<RawFile> Files, string Licence)> downloads, Func<OnrcPlacer> placer, IssueLog log)
    {
        long rows = 0;
        OnrcSnapshotTable Load((OnrcSnapshotChoice Choice, IReadOnlyList<RawFile> Files, string Licence) download)
        {
            var (choice, files, _) = download;
            var date = choice.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            var area = $"{CacheArea}-{(choice.Boundary is { } b ? b.ToString(CultureInfo.InvariantCulture) : "latest")}";
            var key = ReducedCache.Key(CodeHash, files.Select(f => f.Sha256).Append(date));
            var reduction = ReducedCache.GetOrCompute(cache, area, key, () =>
            {
                if (choice.OpenData)
                {
                    using var firms = files[0].OpenRead();
                    using var states = files[1].OpenRead();
                    return OnrcSnapshotReader.ReduceOpenData(choice.Package.Name, choice.Date, firms, states, placer());
                }

                return OnrcSnapshotReader.ReduceOld(choice.Package.Name, choice.Date, [.. files.Select(f => new OnrcSnapshotFile(f.Url, f.OpenRead))], placer());
            }, log);
            reduction.Replay(log);
            rows += reduction.Rows;
            return OnrcSnapshotTable.FromBytes(reduction.Table);
        }

        var timer = Stopwatch.StartNew();
        var newest = downloads[^1];
        var reference = Load(newest);
        var snapshots = downloads.Select(d => new OnrcHistorySnapshot(
            d.Choice.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), d.Choice.Package.Name, d.Choice.Boundary, d.Choice.StockYear,
            d.Licence == SourceRegistry.CkanOglRou10 ? "OGL-ROU-1.0" : "CC BY 4.0")).ToList();
        var intervals = new List<OnrcHistoryInterval>();
        var closures = new Dictionary<string, int[]>(StringComparer.Ordinal);
        var stock = new Dictionary<string, int[]>(StringComparer.Ordinal);
        var intervalCount = downloads.Zip(downloads.Skip(1)).Count(p => IsInterval(p.First.Choice, p.Second.Choice));
        OnrcSnapshotTable? previous = null;
        OnrcSnapshotChoice? previousChoice = null;
        var interval = 0;
        string N(long n) => OnrcSnapshotReduction.N(n);
        for (var s = 0; s < downloads.Count; s++)
        {
            var choice = downloads[s].Choice;
            var table = ReferenceEquals(downloads[s].Files, newest.Files) ? reference : Load(downloads[s]);
            Merge(stock, OnrcHistory.Stock(table, reference, out var stockUnknown), s, downloads.Count);
            if (stockUnknown > 0)
            {
                log.Info("onrc.form", $"ONRC snapshot {choice.Date:yyyy-MM-dd}: {N(stockUnknown)} firms not removed have a code the newest register does not list, so no legal form: counted as other.", choice.Package.Name);
            }

            if (previous is not null && previousChoice is not null && IsInterval(previousChoice, choice))
            {
                var tally = new OnrcIntervalTally();
                Merge(closures, OnrcHistory.Closures(previous, table, reference, tally), interval++, intervalCount);
                var from = previousChoice.Date;
                intervals.Add(new OnrcHistoryInterval(previousChoice.Boundary!.Value, from.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), choice.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)));
                log.Info("onrc.history.interval",
                    $"Closures {previousChoice.Boundary} ({from:yyyy-MM-dd} → {choice.Date:yyyy-MM-dd}, {choice.Date.DayNumber - from.DayNumber} days): {N(tally.Closed)} firms removed, of which {N(tally.RegisteredAndClosed)} registered after the earlier snapshot; {N(tally.FormUnknown)} of no known legal form (counted as other). Not counted: {N(tally.MissingEarlier)} removed codes absent from the earlier snapshot though registered before it; {N(tally.Vanished)} codes not removed in the earlier snapshot are absent from the later one; {N(tally.Reinstated)} removals undone (removed, then not removed).",
                    previousChoice.Boundary!.Value.ToString(CultureInfo.InvariantCulture));
                if (tally.MissingEarlier + tally.Vanished > tally.Closed / 20)
                {
                    log.Warning("onrc.history.unmatched", $"Closures {previousChoice.Boundary}: {N(tally.MissingEarlier + tally.Vanished)} codes could not be followed between the snapshots, more than 5 % of the {N(tally.Closed)} closures; the year's value may be low.", previousChoice.Boundary!.Value.ToString(CultureInfo.InvariantCulture));
                }
            }
            else if (previousChoice is not null && choice.Boundary is null)
            {
                log.Info("onrc.history.partial", $"The newest package ({choice.Date:yyyy-MM-dd}) closes no complete year: its removals since {previousChoice.Date:yyyy-MM-dd} are not published until a package of the next January exists (owner question 4); it gives the firms not removed of {choice.StockYear}.", null);
            }
            else if (previousChoice is not null)
            {
                log.Warning("onrc.history.gap", $"No ONRC package stands for 1 January between {previousChoice.Date:yyyy-MM-dd} and {choice.Date:yyyy-MM-dd} (none within {OnrcHistory.WindowDays} days): the years between have no closures.", null);
            }

            previous = table;
            previousChoice = choice;
        }

        log.Info("onrc.history.time", string.Create(CultureInfo.InvariantCulture, $"ONRC history: {downloads.Count} snapshots, {intervals.Count} years compared in {timer.Elapsed.TotalSeconds:F0} s."), null);
        return new OnrcHistoryResult(snapshots, intervals, closures, stock, rows);
    }

    /// <summary>Two consecutive choices bound a year when they stand for consecutive 1 Januaries.</summary>
    private static bool IsInterval(OnrcSnapshotChoice earlier, OnrcSnapshotChoice later) =>
        earlier.Boundary is { } a && later.Boundary is { } b && b == a + 1;

    private static void Merge(Dictionary<string, int[]> into, Dictionary<string, int[]> part, int slot, int slots)
    {
        foreach (var (place, counts) in part)
        {
            if (!into.TryGetValue(place, out var all))
            {
                into[place] = all = new int[slots * OnrcReduction.Groups];
            }

            Array.Copy(counts, 0, all, slot * OnrcReduction.Groups, OnrcReduction.Groups);
        }
    }
}
