using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>
/// Builds one ONRC dataset (ADR-0077) from the trade register's open data on data.gov.ro: the newest
/// <c>firme-DD-MM-YYYY</c> package of organisation <c>onrc</c> (<c>OD_FIRME.CSV</c>, <c>OD_STARE_FIRMA.CSV</c>,
/// <c>OD_SUCURSALE_ALTE_STATE_MEMBRE.CSV</c>) and the <c>nomenclatoare-DD-MM-YYYY</c> package of the same date
/// (<c>N_STARE_FIRMA.CSV</c>). Licence: CKAN <c>license_id</c> "CC-BY-4.0", "Creative Commons Attribution 4.0"
/// (https://creativecommons.org/licenses/by/4.0/), checked 2026-12-09 for <c>firme-03-12-2026</c> and
/// <c>nomenclatoare-03-12-2026</c> and on every build; commercial use allowed with attribution. The representatives'
/// files (<c>OD_REPREZENTANTI_*</c>) are never downloaded and the authorised activities (<c>OD_CAEN_AUTORIZAT</c>) are not
/// read. The files are reduced once to counts per place (<see cref="OnrcReduction"/>), shared by the four datasets of a
/// run (<see cref="RunMemo{T}"/>) and cached on disk by the files' SHA-256 values (ADR-0049).
/// </summary>
public sealed partial class OnrcDatasetBuilder(OnrcDataset dataset, IComputeCache? cache = null) : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public const string SourceId = "onrc-firms";
    public const string CacheArea = "ro-onrc";

    private const long LargeFileBytes = 500_000_000;

    private static readonly RunMemo<OnrcReduction> Memo = new();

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
                    // Counties hold the firms of no UAT, so UAT → county and county → country are information (the build
                    // report gives those firms per county); regions are exact sums of counties.
                    new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Nuts2, summed, null, IssueSeverity.Error),
                    new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, summed, null, IssueSeverity.Info),
                    new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, summed, null, IssueSeverity.Info),
                ],
                [new RangeCheck([.. dataset.Indicators.Select(i => i.Id)], 0, null, null, IssueSeverity.Error)],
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
        var packages = await ckan.PackageSearchAsync("*:*", "organization:onrc", 100, ct);
        var (firmsPackage, codesPackage, snapshot) = Newest(packages);
        CountySeries.RequireLicence(firmsPackage, SourceRegistry.CkanCcBy40);
        CountySeries.RequireLicence(codesPackage, SourceRegistry.CkanCcBy40);
        var firms = await Fetch(context, firmsPackage, "OD_FIRME", ct);
        var states = await Fetch(context, firmsPackage, "OD_STARE_FIRMA", ct);
        var branches = await Fetch(context, firmsPackage, "OD_SUCURSALE_ALTE_STATE_MEMBRE", ct);
        var names = await Fetch(context, codesPackage, "N_STARE_FIRMA", ct);
        var files = new[] { firms, states, branches, names };
        var key = ReducedCache.Key(CodeHash, files.Select(f => f.Sha256).Append(snapshot.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)));
        var reduction = await Memo.GetAsync(key, context.Issues, async (log, token) =>
        {
            var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, token);
            return ReducedCache.GetOrCompute(cache, CacheArea, key, () =>
            {
                using var f = firms.OpenRead();
                using var s = states.OpenRead();
                using var n = names.OpenRead();
                using var b = branches.OpenRead();
                return OnrcReduction.Reduce(f, s, n, b, snapshot, new OnrcPlacer(context.Geography, localities));
            }, log);
        }, ct);
        reduction.Replay(context.Issues);
        context.RowsRead = (int)Math.Min(int.MaxValue, reduction.FirmsRead);
        var observations = Observations(dataset, reduction, context.Geography);
        var small = observations.Any(o => o.Flag == SmallGroups.Flag);
        var date = snapshot.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture);
        var draft = new DatasetDraft(
            dataset.Id, dataset.Title, dataset.Description, Categories.Economy, dataset.Tags,
            [SourceId, SirutaRegister.Source.Id], dataset.TemporalResolution,
            "Monthly (ONRC publishes a new package on data.gov.ro about once a month); the newest package is read",
            dataset.Indicators, [.. files.Select(f => f.Url)], files.Max(f => f.RetrievedAt),
            snapshot.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            [OnrcDatasets.PackageNote(firmsPackage.Name, date), .. dataset.Notes, .. small ? new[] { SmallGroups.Note } : []],
            FlagLabels: small ? new Dictionary<string, string>(StringComparer.Ordinal) { [SmallGroups.Flag] = SmallGroups.Label } : null,
            SmallGroupFlags: small ? [SmallGroups.Flag] : null);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The newest <c>firme-DD-MM-YYYY</c> package (by the date in its name) and the <c>nomenclatoare-</c> package of the
    /// same date; no pair fails the step.
    /// </summary>
    public static (CkanPackage Firms, CkanPackage Codes, DateOnly Snapshot) Newest(IReadOnlyList<CkanPackage> packages)
    {
        ArgumentNullException.ThrowIfNull(packages);
        var dated = packages
            .Select(p => (Package: p, Match: PackageRegex().Match(p.Name)))
            .Where(p => p.Match.Success && DateOnly.TryParseExact(p.Match.Groups["date"].Value, "dd-MM-yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            .Select(p => (p.Package, Kind: p.Match.Groups["kind"].Value, Date: DateOnly.ParseExact(p.Match.Groups["date"].Value, "dd-MM-yyyy", CultureInfo.InvariantCulture)))
            .ToList();
        foreach (var firms in dated.Where(d => d.Kind == "firme").OrderByDescending(d => d.Date))
        {
            if (dated.FirstOrDefault(d => d.Kind == "nomenclatoare" && d.Date == firms.Date) is { Package: not null } codes)
            {
                return (firms.Package, codes.Package, firms.Date);
            }
        }

        throw new InvalidDataException($"data.gov.ro has no pair of ONRC packages firme-DD-MM-YYYY and nomenclatoare-DD-MM-YYYY of the same date (packages: {string.Join(", ", packages.Select(p => p.Name))}).");
    }

    /// <summary>
    /// Every UAT's values (0 where no firm is seated), each county's sum of its UATs and of its firms on no UAT, each
    /// development region's sum of its counties, and the national sum of every firm; the median age at each level from
    /// the merged age counts, flagged under 20 firms (ADR-0103). Public for tests.
    /// </summary>
    public static List<Observation> Observations(OnrcDataset dataset, OnrcReduction reduction, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(reduction);
        ArgumentNullException.ThrowIfNull(geography);
        var byKey = reduction.Places.ToDictionary(p => p.Key, StringComparer.Ordinal);
        var empty = Empty(reduction);
        var regionOf = RegionOf(geography);
        var groups = new Dictionary<string, List<OnrcPlaceCounts>>(StringComparer.Ordinal);
        void Add(string geoId, OnrcPlaceCounts counts)
        {
            if (!groups.TryGetValue(geoId, out var list))
            {
                groups[geoId] = list = [];
            }

            list.Add(counts);
        }

        var observations = new List<Observation>();
        foreach (var uat in geography.AtLevel(GeoLevels.Lau))
        {
            var counts = byKey.GetValueOrDefault(uat.Id) ?? empty;
            Add(uat.Id, counts);
            if (uat.ParentId is { } county)
            {
                Add(county, counts);
                if (regionOf.GetValueOrDefault(county) is { } region)
                {
                    Add(region, counts);
                }
            }
        }

        foreach (var county in geography.AtLevel(GeoLevels.Nuts3))
        {
            if (byKey.GetValueOrDefault(OnrcReduction.CountyKey(county.Id)) is { } unplaced)
            {
                Add(county.Id, unplaced);
                if (regionOf.GetValueOrDefault(county.Id) is { } region)
                {
                    Add(region, unplaced);
                }
            }
        }

        foreach (var counts in reduction.Places)
        {
            Add(geography.CountryCode, counts);
        }

        foreach (var (geoId, list) in groups)
        {
            var merged = list.Count == 1 ? list[0] : Merge(list, reduction);
            observations.AddRange(dataset.Values(merged, reduction).Select(v => new Observation(v.Indicator, geoId, v.Period, v.Value, null)));
            if (dataset.MedianAge is { } median && OnrcDatasets.Median(merged.Ages) is { } value)
            {
                observations.Add(new Observation(median.Id, geoId, reduction.LastYear.ToString(CultureInfo.InvariantCulture), value,
                    SmallGroups.FlagOf(merged.Ages.Sum(a => (long)a))));
            }
        }

        return observations;
    }

    private static OnrcPlaceCounts Empty(OnrcReduction reduction) =>
        new("", new int[(reduction.LastYear - reduction.FirstYear + 1) * OnrcReduction.Groups], new int[6 * OnrcReduction.Groups],
            new int[OnrcReduction.MaxAge + 1], new int[1], new int[1]);

    private static OnrcPlaceCounts Merge(List<OnrcPlaceCounts> list, OnrcReduction reduction)
    {
        var sum = Empty(reduction);
        foreach (var counts in list)
        {
            AddInto(sum.Registrations, counts.Registrations);
            AddInto(sum.States, counts.States);
            AddInto(sum.Ages, counts.Ages);
            sum.ForeignParent[0] += counts.ForeignParent[0];
            sum.EuBranches[0] += counts.EuBranches[0];
        }

        return sum;
    }

    private static void AddInto(int[] target, int[] source)
    {
        for (var i = 0; i < Math.Min(target.Length, source.Length); i++)
        {
            target[i] += source[i];
        }
    }

    /// <summary>County id → development region id (the region whose NUTS code starts the county's).</summary>
    private static Dictionary<string, string> RegionOf(GeographyReference geography)
    {
        var regionByNuts = geography.AtLevel(GeoLevels.Nuts2).Where(r => r.Codes.Code(GeoCodeSchemes.Nuts) is not null)
            .ToDictionary(r => r.Codes.Code(GeoCodeSchemes.Nuts)!, r => r.Id, StringComparer.Ordinal);
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var county in geography.AtLevel(GeoLevels.Nuts3))
        {
            if ((county.Codes.Code(GeoCodeSchemes.Nuts) ?? county.Id) is { Length: > 4 } nuts && regionByNuts.TryGetValue(nuts[..4], out var region))
            {
                result[county.Id] = region;
            }
        }

        return result;
    }

    private static async Task<RawFile> Fetch(BuildContext context, CkanPackage package, string name, CancellationToken ct)
    {
        var resource = package.Resources.FirstOrDefault(r => string.Equals((r.Name ?? "").Trim(), name + ".CSV", StringComparison.OrdinalIgnoreCase)
                                                             || r.Url.EndsWith("/" + name.ToLowerInvariant() + ".csv", StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"ONRC package {package.Name} has no resource {name}.CSV (resources: {string.Join(", ", package.Resources.Select(r => r.Name))}).");
        if (name.StartsWith("OD_REPREZENTANTI", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("The representatives' files are never downloaded (Research 13).");
        }

        var file = await context.Raw.GetAsync(SourceId, resource.Url, ct);
        var bytes = new FileInfo(file.Path).Length;
        if (!EndsWithNewline(file.Path))
        {
            // data.gov.ro once closed the connection after 15.7 MB of OD_FIRME's 699 MB and the cache kept it (2026-12-09).
            throw new InvalidDataException(string.Create(CultureInfo.InvariantCulture,
                $"ONRC {name}.CSV ({package.Name}) does not end with a line break after {bytes:N0} bytes: the download was cut short. Run the build again with --refresh."));
        }

        if (bytes > LargeFileBytes)
        {
            context.Issues.Info("source.large_file", string.Create(CultureInfo.InvariantCulture,
                $"Large source file {name}.CSV ({package.Name}): {bytes:N0} bytes, last modified {file.LastModified ?? "unknown"}, downloaded {file.RetrievedAt:yyyy-MM-dd}."), file.Url);
        }

        return file;
    }

    /// <summary>True when the file's last byte is a line break (every ONRC file ends with CRLF). Public for tests.</summary>
    public static bool EndsWithNewline(string path)
    {
        using var stream = File.OpenRead(path);
        if (stream.Length == 0)
        {
            return false;
        }

        stream.Seek(-1, SeekOrigin.End);
        return stream.ReadByte() == '\n';
    }

    [GeneratedRegex(@"^(?<kind>firme|nomenclatoare)-(?<date>\d{2}-\d{2}-\d{4})$", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex PackageRegex();
}
