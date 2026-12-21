using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Seap;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Tests.Countries.RO.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Seap;

/// <summary>
/// The contracts files' disk cache (ADR-0049, ADR-0071): what is stored from two real samples is pinned per
/// <see cref="SeapContractReduction.AnalysisVersion"/>, a hit gives the same totals and issues, and a changed file or
/// placement misses it.
/// </summary>
public sealed class SeapContractReductionTests : IDisposable
{
    private const string Area = "ro-seap-contracts";

    // Rows of datagov-raport-contracte-publicate-t-iii-2023.csv (read 2026-12-21), the columns Locatrix reads: a contract
    // with two winners, framework agreements, contracts under them and one of an earlier year.
    private const string Q3 = """
        DENUMIRE_AC|CUI_AC|TIP_ANUNT|NUMAR_ANUNT_ATRIBUIRE|DATA_CONTRACT|NUMAR_CONTRACT|INCHEIAT_PRIN|VALOARE_CONTRACT_RON
        "MUNICIPIUL BUCURESTI"|"4267117"|"Anunt de atribuire"|"CAN1067027"|10/29/2021|"1733"|"Fara acord cadru"|52339511
        "MUNICIPIUL BUCURESTI"|"4267117"|"Anunt de atribuire"|"CAN1067027"|10/29/2021|"1733"|"Fara acord cadru"|52339511
        "UAT JUDETUL ALBA"|"4562583"|"Anunt de atribuire la anunt de participare simplificat"|"SCNA1089231"|7/13/2023|"14569/18"|"Cu acord cadru"|425620
        "UAT JUDETUL ALBA"|"4562583"|"Anunt de atribuire la anunt de participare simplificat"|"SCNA1089231"|7/13/2023|"14572/17"|"Cu acord cadru subsecvent"|212810
        "INSPECTORATUL DE POLITIE AL JUDETULUI ALBA"|"4331058"|"Anunt de atribuire la anunt de participare simplificat"|"SCNA1089242"|7/5/2023|"134513"|"Fara acord cadru"|3159726
        "Spitalul de Pneumoftiziologie Aiud"|"4331066"|"Anunt de atribuire la anunt de participare simplificat"|"SCNA1089895"|7/18/2023|"219"|"Fara acord cadru"|68300
        "Oras Zlatna"|"4331031"|"Anunt de atribuire"|"CAN1105541"|8/28/2023|"58/535"|"Fara acord cadru"|339900
        """;

    // Rows of datagov-raport-contracte-publicate-t-iv-2023.csv; Zlatna's Q3 contract is added again, as a republished
    // notice repeats it.
    private const string Q4 = """
        Autoritate contractanta,CUI autoritate contractanta,Tip anunt,Numar anunt atribuire,Data publicare contract,Numar contract,Incheiat prin,Valoare contract (RON)
        COMUNA CIUGUD,4562516,Anunt de atribuire la anunt de participare simplificat,SCNA1093945,10/12/2023 00:00:00,30/8346,Fara acord cadru,"9,232,193"
        Oras Zlatna,4331031,Anunt de atribuire la anunt de participare simplificat,SCNA1094436,10/20/2023 00:00:00,20638,Fara acord cadru,"29,850"
        Oras Zlatna,4331031,Anunt de atribuire,CAN1105541,08/28/2023 00:00:00,58/535,Fara acord cadru,"339,900"
        R.A. ROMATSA - ADMINISTRATIA ROMANA A SERVICIILOR DE TRAFIC AERIAN,1589932,Anunt de atribuire,CAN1063825,09/30/2021 00:00:00,Acord cadru,Cu acord cadru,
        R.A. ROMATSA - ADMINISTRATIA ROMANA A SERVICIILOR DE TRAFIC AERIAN,1589932,Anunt de atribuire,CAN1063825,10/01/2021 00:00:00,Contract subsecvent nr. 2,Cu acord cadru subsecvent,"162,800"
        """;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static readonly string[] ContractTexts = ["SCNA1089231", "14572/17", "CAN1105541", "58/535", "20638"];

    /// <summary>The stored sums' hash for each reduction version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "0d438c16478c2b209a86c4bb0ec091dd464d6b03ce12df8d46c56ae2eb1fc5ba",
    };

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-seap-cache-").FullName;
    private readonly PublicEntityDirectory _directory = MfPublicEntitiesTests.Directory(new IssueLog());

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void The_reduction_of_the_samples_is_the_one_pinned_for_its_version()
    {
        var sums = SeapContractReduction.Reduce(Files(Q3, Q4), _directory, new IssueLog()).Sums;
        var hash = Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(sums, Json)));

        Assert.Equal((12, 1, 1, 0), (sums.Rows, sums.DuplicatesInFile, sums.DuplicatesAcrossFiles, sums.Revised));
        Assert.Contains(new SeapPlaceSum("RO_1936", SeapContractTotals.TownHall, 2023, 339_900 + 29_850, 2), sums.Placed);
        Assert.Contains(new SeapPlaceSum("RO121", SeapContractTotals.CountyCouncil, 2023, 212_810 + 68_300, 2), sums.Placed);
        Assert.True(Pinned.TryGetValue(SeapContractReduction.AnalysisVersion, out var pinned),
            $"No hash pinned for AnalysisVersion {SeapContractReduction.AnalysisVersion}: add [{SeapContractReduction.AnalysisVersion}] = \"{hash}\".");
        Assert.True(pinned == hash,
            $"The reduction of the samples changed ({hash}) while AnalysisVersion is still {SeapContractReduction.AnalysisVersion}: " +
            "bump it and pin the new hash under the new version, in the same change (ADR-0071).");
    }

    [Fact]
    public void A_hit_gives_the_same_observations_and_reports_the_stored_issues_again()
    {
        // Day-first and month-first dates in one file: a warning found while reading.
        var files = Files(Q3 + "\n\"Oras Zlatna\"|\"4331031\"|\"Anunt de atribuire\"|\"CAN1\"|28/8/2023|\"1\"|\"Fara acord cadru\"|0.1", Q4);
        var geography = MatcherGeography.Create();
        var direct = new IssueLog();
        var read = SeapContractReduction.Load(null, Area, files, _directory, direct);

        var first = new IssueLog();
        SeapContractReduction.Load(Cache(), Area, files, _directory, first);
        var second = new IssueLog();
        var hit = SeapContractReduction.Load(Cache(), Area, files, _directory, second);

        Assert.Contains(second.Issues, i => i.Code == IssueCodes.CacheReused && i.Message.Contains("read from the disk cache", StringComparison.Ordinal));
        Assert.Single(second.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Severity == IssueSeverity.Warning);
        Assert.Equal(2, second.Issues.Count(i => i.Code == "seap.file"));
        Assert.Equal(first.Issues.Where(i => i.Code != IssueCodes.CacheReused), second.Issues.Where(i => i.Code != IssueCodes.CacheReused));
        Assert.Equal(read.Observations([2021, 2023], geography), hit.Observations([2021, 2023], geography));
        var (a, b) = (new IssueLog(), new IssueLog());
        read.Report(a, [2023], "test");
        hit.Report(b, [2023], "test");
        Assert.Equal(a.Issues, b.Issues);
        Assert.Throws<InvalidOperationException>(() => hit.AddFile(2, [], SeapContractsReader.SlashOrder.MonthFirst));
    }

    [Fact]
    public void A_changed_file_label_or_placement_or_other_code_misses_the_cache()
    {
        var files = Files(Q3, Q4);
        var key = SeapContractReduction.Key("code", files, _directory);

        Assert.Equal(key, SeapContractReduction.Key("code", files, _directory));
        Assert.NotEqual(key, SeapContractReduction.Key("code2", files, _directory));
        Assert.NotEqual(key, SeapContractReduction.Key("code", Files(Q3, Q4 + "\n"), _directory));
        Assert.NotEqual(key, SeapContractReduction.Key("code", [files[1], files[0]], _directory));
        Assert.NotEqual(key, SeapContractReduction.Key("code", [files[0] with { Label = "2024 T3" }, files[1]], _directory));
        var fewer = PublicEntityDirectory.Build([.. _directory.Entities.Select(e => e.Entity).Where(e => e.Cui != "4331066")],
            MatcherGeography.Create(), null, new IssueLog());
        Assert.NotEqual(key, SeapContractReduction.Key("code", files, fewer));

        SeapContractReduction.Load(Cache(), Area, files, _directory, new IssueLog());
        var issues = new IssueLog();
        var changed = SeapContractReduction.Load(Cache(), Area, Files(Q3, Q4.Replace("9,232,193", "9,232,194", StringComparison.Ordinal)), _directory, issues);
        Assert.DoesNotContain(issues.Issues, i => i.Message.Contains("read from the disk cache", StringComparison.Ordinal));
        Assert.Contains(new SeapPlaceSum("RO_1071", SeapContractTotals.TownHall, 2023, 9_232_194, 1), changed.Sums.Placed);
    }

    [Fact]
    public void A_failed_read_stores_nothing_and_still_reports_what_was_found_before_it()
    {
        var issues = new IssueLog();

        Assert.Throws<InvalidDataException>(() => SeapContractReduction.Load(Cache(), Area, Files(Q3, "a,b\n1,2"), _directory, issues));

        Assert.Single(issues.Issues, i => i.Code == "seap.file");
        Assert.Empty(Directory.EnumerateFiles(Path.Combine(_dir, DiskComputeCache.Folder, Area)));
    }

    [Fact]
    public void An_entry_holds_no_contract()
    {
        var files = Files(Q3, Q4);
        SeapContractReduction.Load(Cache(), Area, files, _directory, new IssueLog());

        var entry = File.ReadAllText(Assert.Single(Directory.EnumerateFiles(Path.Combine(_dir, DiskComputeCache.Folder, Area))));

        Assert.All(ContractTexts, text => Assert.DoesNotContain(text, entry, StringComparison.Ordinal));
    }

    private DiskComputeCache Cache() => new(new RawStoreOptions { Directory = _dir });

    private List<SeapContractFile> Files(params string[] texts) =>
        [.. texts.Select((text, i) =>
        {
            var bytes = Encoding.UTF8.GetBytes(text);
            var sha = Convert.ToHexStringLower(SHA256.HashData(bytes));
            var path = Path.Combine(_dir, sha + ".csv");
            File.WriteAllBytes(path, bytes);
            return new SeapContractFile($"2023 T{i + 3}", new RawFile($"https://data.gov.ro/t{i + 3}.csv", path, sha, DateTimeOffset.UnixEpoch, FromCache: true));
        })];
}
