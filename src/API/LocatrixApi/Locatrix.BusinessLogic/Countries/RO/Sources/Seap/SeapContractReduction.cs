using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Seap;

/// <summary>A quarterly contracts file to read: its label in the build report ("2025 T3") and the file.</summary>
public sealed record SeapContractFile(string Label, RawFile File);

/// <summary>Rows left out before placing, by reason.</summary>
public sealed record SeapLeftOut(string Reason, double Value, int Count);

/// <summary>Counted contracts of a year.</summary>
public sealed record SeapYearSum(int Year, double Value, int Count);

/// <summary>Contracts of a place, a part of its total and a year.</summary>
public sealed record SeapPlaceSum(string Geo, string Part, int Year, double Value, int Count);

/// <summary>Contracts of a year in a bucket of the reconciliation.</summary>
public sealed record SeapBucketSum(int Year, string Bucket, double Value, int Count);

/// <summary>Contracts of an authority that is not in the MF list, all years.</summary>
public sealed record SeapAuthoritySum(string Cui, string Name, double Value, int Count);

/// <summary>All contracts files reduced to sums (<see cref="SeapContractTotals"/>); no contract row.</summary>
/// <param name="Large">The report's line for each contract above <see cref="SeapContractTotals.LargeContract"/> lei.</param>
public sealed record SeapContractSums(
    int Rows, int DuplicatesInFile, int DuplicatesAcrossFiles, int Revised,
    IReadOnlyList<SeapLeftOut> LeftOut,
    IReadOnlyList<SeapYearSum> ByYear,
    IReadOnlyList<SeapPlaceSum> Placed,
    IReadOnlyList<SeapBucketSum> ByBucket,
    IReadOnlyList<SeapAuthoritySum> NotInList,
    IReadOnlyList<string> Large);

/// <summary>What the disk cache holds: the sums and the issues found while reading, reported again on a hit.</summary>
public sealed record SeapStoredReduction(SeapContractSums Sums, IReadOnlyList<BuildIssue> Issues);

/// <summary>
/// The contracts files read once and kept as sums in the disk cache (<see cref="ReducedCache"/>, ADR-0049, ADR-0071).
/// <para>
/// One entry for all files, not one per file: a contract is counted once across files (a later quarter republishes a
/// third of them), which needs every contract's identity, and the cache must not hold contracts. The sums are per place,
/// not per authority: 2022 values have bani, and a sum of doubles depends on the order they are added in, so adding
/// per-authority sums up later would change published digits. The placing itself (MF's list, names, geography) runs in
/// every build; the place it gives each authority is in the key.
/// </para>
/// </summary>
public static class SeapContractReduction
{
    /// <summary>
    /// The reduction's version in its cache key (ADR-0071): bump it in the same change as anything that may change the sums
    /// or the issues (and add the new pinned hash in <c>SeapContractReductionTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>The code that decides the sums: reading, counting once, placing, and the readers under them.</summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/Seap/SeapContractReduction.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Seap/SeapContractTotals.Reduce.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Seap/SeapContractsReader.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Seap/MfPublicEntities.cs",
        "Locatrix.BusinessLogic/Core/Formats/BiffValidator.cs",
        "Locatrix.BusinessLogic/Core/Formats/CompoundFile.cs",
        "Locatrix.BusinessLogic/Core/Formats/CsvReader.cs",
        "Locatrix.BusinessLogic/Core/Formats/OdsReader.cs",
        "Locatrix.BusinessLogic/Core/Formats/XlsxReader.cs",
        "Locatrix.BusinessLogic/Core/Text/",
    ];

    /// <summary>The packages the files are read with (their versions are in the key).</summary>
    public static readonly IReadOnlyList<string> Packages = ["ExcelDataReader"];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, Packages);

    /// <summary>The cache key: the code, each file (label and URL are in the stored issues) in reading order, and every authority's place.</summary>
    public static string Key(IEnumerable<SeapContractFile> files, PublicEntityDirectory directory) => Key(CodeHash, files, directory);

    public static string Key(string codeHash, IEnumerable<SeapContractFile> files, PublicEntityDirectory directory)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(directory);
        return ReducedCache.Key(codeHash, files.Select(f => $"{f.File.Sha256} {f.Label} {f.File.Url}").Append($"places {PlacesHash(directory)}"));
    }

    /// <summary>The totals of <paramref name="files"/>: from the disk cache when it holds them, else read, with the same issues either way.</summary>
    public static SeapContractTotals Load(
        IComputeCache? cache, string area, IReadOnlyList<SeapContractFile> files, PublicEntityDirectory directory, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(issues);
        var stored = ReducedCache.GetOrCompute(cache, area, Key(files, directory), () =>
        {
            var log = new IssueLog();
            try
            {
                return Reduce(files, directory, log);
            }
            catch
            {
                // Nothing is stored; what was found before the failure is still reported.
                issues.Replay(log.Issues);
                throw;
            }
        }, issues);
        issues.Replay(stored.Issues);
        return SeapContractTotals.From(directory, stored.Sums);
    }

    /// <summary>Reads every file in order and adds its contracts up. Public for tests.</summary>
    public static SeapStoredReduction Reduce(IReadOnlyList<SeapContractFile> files, PublicEntityDirectory directory, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(issues);
        var totals = new SeapContractTotals(directory);
        for (var i = 0; i < files.Count; i++)
        {
            var clock = Stopwatch.StartNew();
            var (label, file) = files[i];
            var rows = ReadFile(file, out var order, issues, label);
            totals.AddFile(i, rows, order);
            issues.Info("seap.file", string.Create(CultureInfo.InvariantCulture,
                $"{label}: {rows.Count:N0} contract rows ({SeapContractsReader.Sniff(file.Path)}, {new FileInfo(file.Path).Length / 1e6:0.0} MB, read in {clock.Elapsed.TotalSeconds:0.0} s)."), file.Url);
        }

        return new SeapStoredReduction(totals.Sums, issues.Issues);
    }

    /// <summary>
    /// Reads every contract row of a file (all sheets; header rows found by name, repeated ones skipped) and the order of
    /// its slash dates. A file without a recognisable header fails the step (its layout changed).
    /// </summary>
    public static List<SeapContractRow> ReadFile(RawFile file, out SeapContractsReader.SlashOrder order, IssueLog issues, string label)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(issues);
        var rows = new List<SeapContractRow>();
        SeapColumns? cols = null;
        foreach (var cells in SeapContractsReader.StreamRows(file.Path))
        {
            if (SeapContractsReader.FindColumns(cells) is { } header)
            {
                cols = header;
                continue;
            }

            if (cols is not null && SeapContractsReader.ReadRow(cols, cells) is { } row && row.Cui.Length > 0)
            {
                rows.Add(row);
            }
        }

        if (cols is null)
        {
            throw new InvalidDataException($"SEAP contracts {label}: no header row naming the authority's CUI, the award notice, the contract number, date and value; the layout changed.");
        }

        var found = SeapContractsReader.OrderOf(rows.Select(r => r.DateText));
        if (found is null)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"SEAP contracts {label}: some dates read day first and others month first; read month first.", file.Url);
        }

        order = found ?? SeapContractsReader.SlashOrder.MonthFirst;
        return rows;
    }

    /// <summary>What the reduction takes from the directory: the role and the place of every CUI.</summary>
    private static string PlacesHash(PublicEntityDirectory directory)
    {
        var text = new StringBuilder();
        foreach (var e in directory.Entities.OrderBy(e => e.Entity.Cui, StringComparer.Ordinal))
        {
            text.Append(e.Entity.Cui).Append('\t').Append(e.Role).Append('\t').Append(e.Uat?.Id).Append('\t').Append(e.County?.Id).Append('\n');
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }
}
