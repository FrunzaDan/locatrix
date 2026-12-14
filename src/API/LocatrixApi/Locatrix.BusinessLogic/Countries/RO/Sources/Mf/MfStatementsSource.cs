using System.Diagnostics;
using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>What both statement datasets read: the reduction, the files and the ANAF package.</summary>
public sealed record MfStatementsInput(MfReduction Reduction, IReadOnlyList<MfStatementFile> Files, IReadOnlyList<string> Urls, DateTimeOffset RetrievedAt, string? Updated, string AnafPackage);

/// <summary>
/// Downloads the statement files (<see cref="MfStatementFiles"/>) and ANAF's identification file, places every filer by
/// its CUI at its seat (<see cref="AnafSeats"/>) and sums per place and year (<see cref="MfYear"/>). The reduction is kept
/// in the disk cache under each dataset's id (ADR-0049) and, within one run, computed once for both datasets.
/// </summary>
public static class MfStatementsSource
{
    public const string AnafPackage = "date_de_identificare_platitori_actualizate_iunie_2026";

    /// <summary>The June 2021 identification file: seats of firms the 2026 file no longer lists.</summary>
    public const string OlderAnafPackage = "date_de_identificare_platitori_actualizate_iunie_2021";

    private static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/MfStatementsSource.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/MfStatementReader.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/MfStatementLayout.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/MfStatementFiles.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/MfReduction.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/AnafIdentification.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/CaenSections.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/CaenRev3.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mf/CaenRev3Table.cs",
        "Locatrix.BusinessLogic/Countries/RO/Geography/UatNameMatcher.cs",
    ];

    private static readonly Lazy<string> CodeHash = new(() => StepCode.Hash(CodePaths));

    private static readonly SemaphoreSlim Gate = new(1, 1);

    private static (string Key, MfReduction Reduction)? _memo;

    public static async Task<MfStatementsInput> LoadAsync(BuildContext context, IComputeCache? cache, string datasetId, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var packages = await ckan.PackageSearchAsync("situatii_financiare", "organization:mfp", 100, ct);
        var files = MfStatementFiles.Select(packages, s => context.Issues.Warning(IssueCodes.SourceMissingResource, s));
        var updated = packages.Where(p => MfStatementFiles.IsStatementsPackage(p.Name)).Select(p => p.MetadataModified)
            .Where(m => m is { Length: >= 10 }).Select(m => m![..10]).Max(StringComparer.Ordinal);
        context.Issues.Info("mf.files", "MF statement files read (the file modified last per year and filer type): "
            + string.Join("; ", files.Select(f => $"{f.Year} {f.Type}: {Path.GetFileName(new Uri(f.Url).LocalPath)} ({f.Package})")) + ".");

        var anafPackage = await ckan.PackageShowAsync(AnafPackage, ct);
        CountySeries.RequireLicence(anafPackage, Core.Sources.SourceRegistry.CkanCcBy40);
        var anafResources = AnafHalves(anafPackage);
        var raw = new List<RawFile>();
        foreach (var resource in anafResources)
        {
            raw.Add(await context.Raw.GetAsync(MfModule.AnafSourceId, resource.Url, ct));
        }

        // The 2021 file (the oldest with a header) places firms deregistered since, which the 2026 file no longer lists.
        var older = await ckan.PackageShowAsync(OlderAnafPackage, ct);
        CountySeries.RequireLicence(older, Core.Sources.SourceRegistry.CkanCcBy40);
        var olderFile = older.Resources.Where(r => r.Url.EndsWith(".csv", StringComparison.OrdinalIgnoreCase)).ToList() is [var single]
            ? single : throw new InvalidDataException($"{OlderAnafPackage}: expected one CSV file.");
        raw.Add(await context.Raw.GetAsync(MfModule.AnafSourceId, olderFile.Url, ct));
        var anafFiles = raw.ToList();
        var dataFiles = new List<(MfStatementFile File, RawFile Data, RawFile Spec)>();
        foreach (var file in files)
        {
            var data = await context.Raw.GetAsync(file.SourceId, file.Url, ct);
            var spec = await context.Raw.GetAsync(file.SourceId, file.SpecUrl, ct);
            dataFiles.Add((file, data, spec));
            raw.Add(data);
            raw.Add(spec);
        }

        var key = ReducedCache.Key(CodeHash.Value, raw.Select(r => r.Sha256));
        MfReduction reduction;
        await Gate.WaitAsync(ct);
        try
        {
            if (_memo is { } memo && memo.Key == key)
            {
                reduction = memo.Reduction;
            }
            else
            {
                var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
                reduction = ReducedCache.GetOrCompute(cache, datasetId, key, () => Reduce(context.Geography, localities, anafFiles, dataFiles), context.Issues);
                _memo = (key, reduction);
            }
        }
        finally
        {
            Gate.Release();
        }

        foreach (var line in reduction.AnafReport)
        {
            var (severity, message) = (line.Split('|', 2)[0], line.Split('|', 2)[^1]);
            if (severity == IssueSeverity.Warning)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, message, AnafPackage);
            }
            else
            {
                context.Issues.Info("anaf.seats", message, AnafPackage);
            }
        }

        return new MfStatementsInput(reduction, files, [.. raw.Select(r => r.Url)], raw.Max(r => r.RetrievedAt), updated, AnafPackage);
    }

    /// <summary>The package's two halves (a and b), the text file modified last of each.</summary>
    public static IReadOnlyList<CkanResource> AnafHalves(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        var halves = package.Resources
            .Where(r => r.Url.EndsWith(".txt", StringComparison.OrdinalIgnoreCase))
            .GroupBy(r => Path.GetFileName(new Uri(r.Url).LocalPath).Contains("_b", StringComparison.OrdinalIgnoreCase) ? "b" : "a")
            .Select(g => g.OrderByDescending(r => r.LastModified ?? "", StringComparer.Ordinal).First())
            .OrderBy(r => r.Url, StringComparer.Ordinal)
            .ToList();
        return halves.Count == 2 ? halves : throw new InvalidDataException($"{package.Name}: expected two text files (a and b), found {halves.Count}.");
    }

    private static MfReduction Reduce(
        GeographyReference geography, UatLocalities localities, IReadOnlyList<RawFile> anafFiles,
        IReadOnlyList<(MfStatementFile File, RawFile Data, RawFile Spec)> dataFiles)
    {
        var clock = Stopwatch.StartNew();
        var seats = new AnafSeats(geography, localities);
        var badAnaf = 0;
        var added = new List<string>();
        foreach (var file in anafFiles)
        {
            MfStatementReader.RequireComplete(file.Path, Path.GetFileName(new Uri(file.Url).LocalPath));
            using var reader = AnafIdentification.Open(file.Path);
            var count = seats.AddAll(AnafIdentification.Read(reader, _ => badAnaf++));
            added.Add(string.Create(CultureInfo.InvariantCulture, $"{Path.GetFileName(new Uri(file.Url).LocalPath)}: {count:N0}"));
        }

        var reduction = new MfReduction();
        var anafLog = new IssueLog();
        seats.Report(anafLog, AnafPackage);
        reduction.AnafReport.AddRange(anafLog.Issues.Select(i => $"{i.Severity}|{i.Message}"));
        reduction.AnafReport.Add(string.Create(CultureInfo.InvariantCulture,
            $"{IssueSeverity.Info}|ANAF identification read in {clock.Elapsed.TotalSeconds:0} s; tax codes added per file, newest first: {string.Join("; ", added)}; {badAnaf:N0} rows unreadable. Rows with a deregistration date (DATA_RADIERE) by year: {string.Join(", ", seats.DeregisteredByYear.Select(d => $"{d.Key}: {d.Value:N0}"))}."));

        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var cp1250 = Encoding.GetEncoding(1250);
        var country = geography.CountryCode;
        foreach (var year in dataFiles.GroupBy(f => f.File.Year).OrderBy(g => g.Key))
        {
            var y = new MfYear { Year = year.Key };
            var seen = new HashSet<long>();
            long repeated = 0;
            double notInAnafTurnover = 0, notInAnafEmployees = 0, countyOnlyTurnover = 0, nowhereTurnover = 0;
            var measures = new HashSet<MfMeasure>();
            foreach (var (file, data, spec) in year.OrderBy(f => f.File.Type))
            {
                var layout = MfStatementLayout.Parse(cp1250.GetString(spec.ReadAllBytes()));
                measures.UnionWith(layout.Columns);
                foreach (var note in layout.Notes)
                {
                    y.Report.Add($"{file.Year} {file.Type} specification: {note}.");
                }

                MfStatementReader.RequireComplete(data.Path, Path.GetFileName(new Uri(file.Url).LocalPath));
                var bad = new List<MfBadRow>();
                long rows = 0, implausible = 0, employeesDropped = 0;
                foreach (var statement in MfStatementReader.Read(MfStatementReader.Lines(data.Path), layout, bad))
                {
                    rows++;
                    if (!seen.Add(statement.Cui))
                    {
                        repeated++;
                        continue;
                    }

                    if (!MfStatementReader.Plausible(statement, out var dropped))
                    {
                        implausible++;
                        continue;
                    }

                    employeesDropped += dropped ? 1 : 0;
                    var seat = seats.SeatOf(statement.Cui, out var listed);
                    var entity = seat is null ? null : geography.Matcher.ById(seat);
                    string? uat = entity?.Level == Domain.Geography.GeoLevels.Lau ? entity.Id : null;
                    var county = uat is not null ? entity!.ParentId : entity?.Id;
                    var turnover = statement.Values[(int)MfMeasure.NetTurnover];
                    if (!listed)
                    {
                        y.NotInAnaf++;
                        notInAnafTurnover += turnover;
                        notInAnafEmployees += statement.Values[(int)MfMeasure.Employees];
                    }
                    else if (county is null)
                    {
                        y.Nowhere++;
                        nowhereTurnover += turnover;
                    }
                    else if (uat is null)
                    {
                        y.CountyOnly++;
                        countyOnlyTurnover += turnover;
                    }

                    int section;
                    if (year.Key >= CaenRev3.FirstMixedYear)
                    {
                        var letters = CaenRev3.SectionsOf(statement.Caen, CaenRev3.Correspondence);
                        section = letters.Length == 1 ? letters[0] - 'A' : -1;
                        if (section < 0)
                        {
                            y.LeaveOutOfSections(statement.Caen, letters, statement);
                        }
                    }
                    else
                    {
                        section = CaenSections.SectionOf(statement.Caen) is { } letter ? letter - 'A' : -1;
                    }

                    if (section < 0)
                    {
                        y.NoSection++;
                    }

                    y.Filers++;
                    y.Add(uat, county, country, statement, section);
                }

                y.Report.Add(string.Create(CultureInfo.InvariantCulture,
                    $"{file.Year} {file.Type}: {rows:N0} rows of {Path.GetFileName(new Uri(file.Url).LocalPath)} ({new FileInfo(data.Path).Length / 1e6:0.0} MB, {layout.Columns.Count} columns){(bad.Count > 0 ? $"; {bad.Count:N0} rows unreadable, first: line {bad[0].Line} ({bad[0].Reason})" : "")}{(implausible > 0 ? $"; {implausible:N0} statements left out (a line of {MfStatementReader.MaxLei:N0} lei or more)" : "")}{(employeesDropped > 0 ? $"; {employeesDropped:N0} average employee counts below 0 or above {MfStatementReader.MaxEmployees:N0} read as 0" : "")}."));
            }

            y.Measures = [.. measures.Order()];
            y.Report.Add(string.Create(CultureInfo.InvariantCulture,
                $"{year.Key}: {y.Filers:N0} filers (one per CUI; {repeated:N0} repeated rows, the first file's kept); not in ANAF's file {y.NotInAnaf:N0} (net turnover {notInAnafTurnover:N0} lei, {notInAnafEmployees:N0} employees; national total only); seat in a county only {y.CountyOnly:N0} ({countyOnlyTurnover:N0} lei); seat in no county {y.Nowhere:N0} ({nowhereTurnover:N0} lei); {(year.Key >= CaenRev3.FirstMixedYear ? "in no CAEN Rev.2 section (no class of either revision, or a CAEN Rev.3 code whose Rev.2 classes span sections)" : "CAEN code in no CAEN Rev.2 section")} {y.NoSection:N0}."));
            reduction.Years.Add(y);
        }

        return reduction;
    }
}
