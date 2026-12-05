using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// EU projects contracted under the 2014–2020 operational programmes, per municipality, town and commune, from the
/// Ministry of European Investments and Projects' "Lista proiectelor contractate" (package <c>proiecte-contractate</c> on
/// data.gov.ro, OGL-ROU-1.0; ADR-0046). The package holds one XLSX per programme per quarterly cut-off date; the latest
/// file of each of POR, POIM, POC, POCU, POCA, POAD and POAT is read (the lists are cumulative, so older cut-offs are never
/// added). A row is a project (deduplicated by its SMIS code within the file) with a county, a locality, the EU funds
/// contracted and the payments made to the beneficiary up to the cut-off. A project is placed on a UAT only when its county
/// is one county and its locality is a UAT of it; multi-county, regional and national projects, projects without a
/// location column (POIM has a county only), and villages or other localities that are no UAT are reported with their
/// counts and sums and never spread over places.
/// </summary>
public sealed partial class MipeProjectsBuilder : IDatasetBuilder
{
    public const string PackageName = "proiecte-contractate";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Projects = new(
        "eu_projects", "EU-funded projects (2014–2020 programmes, contracted)",
        "Number of projects in the Ministry's list of contracted projects of the 2014–2020 operational programmes (POR, POIM, POC, POCU, POCA, POAD, POAT) whose single implementation locality is this municipality, town or commune, at the list's cut-off date; county and national values are sums of the UAT values. Projects in several counties or localities, regional and national projects are not on any place.",
        "projects", Aggregation.Sum, 0, CountyAndCountry);

    public static readonly IndicatorDefinition Funds = new IndicatorDefinition(
        "eu_projects_funds", "EU funds in contracted projects (lei)",
        "EU funds (the \"Fonduri UE\" part of the eligible value) of the contracted projects placed in this municipality, town or commune, in nominal lei, at the list's cut-off date. A contract value signed over several years, not a payment and not budget execution; county and national values are sums of the UAT values.",
        "lei", Aggregation.Sum, 0, CountyAndCountry) with
    { MoneyBasis = IndicatorMoneyBasis.Contracted };

    public static readonly IndicatorDefinition Paid = new IndicatorDefinition(
        "eu_projects_paid", "Paid to beneficiaries of EU-funded projects (lei)",
        "Payments made to the beneficiaries of the contracted projects placed in this municipality, town or commune, cumulative from each project's start to the list's cut-off date, in nominal lei (the EU funds and the national contribution paid, as the list gives them). County and national values are sums of the UAT values.",
        "lei", Aggregation.Sum, 0, CountyAndCountry) with
    { MoneyBasis = IndicatorMoneyBasis.Paid };

    /// <summary>The 2014–2020 programmes read, in the order of the build report.</summary>
    public static readonly IReadOnlyList<string> Programmes = ["POR", "POIM", "POC", "POCU", "POCA", "POAD", "POAT"];

    /// <summary>
    /// Counties the POR list writes as vehicle-registration codes (all twelve are in Muntenia and Oltenia; "NV" and other
    /// codes outside this list stay unmatched and are reported).
    /// </summary>
    private static readonly Dictionary<string, string> CountyCodes = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["AG"] = "ARGES",
        ["CL"] = "CALARASI",
        ["DB"] = "DAMBOVITA",
        ["DJ"] = "DOLJ",
        ["GJ"] = "GORJ",
        ["GR"] = "GIURGIU",
        ["IL"] = "IALOMITA",
        ["MH"] = "MEHEDINTI",
        ["OT"] = "OLT",
        ["PH"] = "PRAHOVA",
        ["TR"] = "TELEORMAN",
        ["VL"] = "VALCEA",
    };

    private static readonly HashSet<string> NationalKeys = new(StringComparer.Ordinal)
    {
        "RO", "ROMANIA", "NATIONAL", "NIVEL NATIONAL", "TOATE REGIUNILE", "TOATE JUDETELE",
    };

    private static readonly HashSet<string> RegionKeys = new(StringComparer.Ordinal)
    {
        "NORD VEST", "CENTRU", "NORD EST", "SUD EST", "SUD MUNTENIA", "BUCURESTI ILFOV", "SUD VEST OLTENIA", "SUD VEST", "VEST",
    };

    public string DatasetId => "ro-eu-projects";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Projects, Funds, Paid];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var chosen = ChooseFiles(package.Resources, context.Issues);
        var period = chosen.Values.Select(f => f.CutOff.Period).Order(StringComparer.Ordinal).Last();
        var files = new List<ProgrammeFile>();
        foreach (var programme in Programmes)
        {
            if (!chosen.TryGetValue(programme, out var pick))
            {
                context.Issues.Warning(IssueCodes.SourceMissingResource, $"The package has no list for {programme}; it is not in the dataset.", PackageName);
                continue;
            }

            var raw = await context.Raw.GetAsync(SourceRegistry.MipeProjects.Id, pick.Url, ct);
            var sheet = ReadWorkbook(programme, raw.ReadAllBytes(), context.Issues);
            if (sheet.Header is { } header && header != pick.CutOff.Text)
            {
                context.Issues.Warning(IssueCodes.ValueOutOfRange, $"{programme}: the resource is named for the cut-off {pick.CutOff.Text} but the file says '{header}'; the file name's date is used.", pick.Url);
            }

            files.Add(new ProgrammeFile(programme, pick.CutOff, pick.Url, sheet));
            context.RowsRead += sheet.Rows.Count;
        }

        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var observations = Place(files, period, context, localities);
        var cutOffs = string.Join(", ", files.Select(f => $"{f.Programme} {f.CutOff.Text}"));
        var draft = new DatasetDraft(
            DatasetId,
            "EU projects contracted under the 2014–2020 programmes, per municipality (MIPE)",
            "Projects contracted under the 2014–2020 operational programmes (POR, POIM, POC, POCU, POCA, POAD, POAT) from the Ministry of European Investments and Projects' list: number of projects, EU funds contracted and payments made to beneficiaries up to the list's cut-off date, per municipality, town and commune, with county and national totals computed by Locatrix.",
            Categories.PublicMoney, ["EU funds", "projects", "POR", "POIM", "POC", "POCU", "uat"],
            [SourceRegistry.MipeProjects.Id, SourceRegistry.InsSiruta.Id], TemporalResolution.Snapshot, "Quarterly (MIPE adds a cut-off file per programme)",
            DraftIndicators, files.Select(f => f.Url).ToList(), DateTimeOffset.UtcNow, package.MetadataModified?[..10],
            [
                $"One snapshot, named for the latest cut-off ({period}). Files read, one per programme, the latest each: {cutOffs}. The lists are cumulative to their cut-off date, so a programme's older files are not used and nothing is counted twice.",
                "Money, nominal lei: EU funds are the contract value of the EU part (what was signed for the project, over several years); payments are what the beneficiaries had received by the cut-off. The two are never added; neither is budget execution of the place, and a project's money says nothing about need or about wrongdoing.",
                "A project (one SMIS code once per file) is placed on a UAT when its county is one county and its locality is a UAT of it (municipality, town or commune, matched by name). Projects in several counties or localities, regional and national projects, villages that are no UAT, and the POIM and POAT lists, which carry no usable locality, are not on any place: the build report lists their counts and sums per programme. POIM's projects in one county are published per county in a dataset of their own.",
                "County and national values are sums of the UAT values, so they leave out the projects that no UAT was found for; a UAT's value is the money of projects that name it, not the money spent in it (a project can serve other places).",
                "Counts and money, neither better nor worse.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>A cut-off date as the list names it: the text ("2025-08-31") and its year-month period ("2025-08").</summary>
    public sealed record CutOff(string Text, string Period);

    private sealed record Pick(string Url, CutOff CutOff, string Modified);

    public sealed record ProgrammeFile(string Programme, CutOff CutOff, string Url, ProgrammeSheet Sheet);

    /// <summary>One project row of a list.</summary>
    public sealed record ProjectRow(string Smis, string County, string Locality, double EuFunds, double Paid);

    /// <summary>One list read: its data rows (all rows with a SMIS code), whether it has a locality column, and the file's own cut-off line.</summary>
    public sealed record ProgrammeSheet(IReadOnlyList<ProjectRow> Rows, bool HasLocality, string? Header, int NonDataRows);

    [GeneratedRegex(@"(?<d>\d{1,2})[\.\s-]+(?<m>\d{1,2})[\.\s-]+(?<y>\d{4})", RegexOptions.CultureInvariant, 200)]
    private static partial Regex NumericDate();

    [GeneratedRegex(@"(?:(?<d>\d{1,2})[\s-]*)?(?<m>ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie|dececembrie)[\s-]*(?<y>\d{4})", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase, 200)]
    private static partial Regex NamedDate();

    private static readonly string[] MonthPrefixes = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"];

    /// <summary>The cut-off date named in a resource's name or file name ("la 30 iunie 2018", "31.12.2018", "31-august-2025", "februarie 2023"), or null.</summary>
    public static CutOff? ParseCutOff(string text)
    {
        var named = NamedDate().Match(text);
        if (named.Success)
        {
            var month = Array.IndexOf(MonthPrefixes, named.Groups["m"].Value[..3].ToLowerInvariant()) + 1;
            var day = named.Groups["d"].Success ? int.Parse(named.Groups["d"].Value, CultureInfo.InvariantCulture) : 0;
            return Make(int.Parse(named.Groups["y"].Value, CultureInfo.InvariantCulture), month, day);
        }

        var numeric = NumericDate().Match(text);
        return numeric.Success
            ? Make(int.Parse(numeric.Groups["y"].Value, CultureInfo.InvariantCulture), int.Parse(numeric.Groups["m"].Value, CultureInfo.InvariantCulture), int.Parse(numeric.Groups["d"].Value, CultureInfo.InvariantCulture))
            : null;

        static CutOff? Make(int year, int month, int day) =>
            month is >= 1 and <= 12
                ? new CutOff(day > 0 ? string.Create(CultureInfo.InvariantCulture, $"{year:0000}-{month:00}-{day:00}") : string.Create(CultureInfo.InvariantCulture, $"{year:0000}-{month:00}"), string.Create(CultureInfo.InvariantCulture, $"{year:0000}-{month:00}"))
                : null;
    }

    /// <summary>The programme a resource belongs to, from the first word of its name ("POIM – Lista …"), or null.</summary>
    public static string? ProgrammeOf(string? name)
    {
        var first = (name ?? "").Trim().Split([' ', '-', '–', ' '], 2, StringSplitOptions.RemoveEmptyEntries).FirstOrDefault()?.ToUpperInvariant();
        return first is not null && Programmes.Contains(first) ? first : null;
    }

    /// <summary>The latest cut-off file of each programme (ties: the later modification). Resources that name no programme or no date are reported.</summary>
    public static Dictionary<string, (string Url, CutOff CutOff)> ChooseFiles(IReadOnlyList<CkanResource> resources, IssueLog issues)
    {
        var best = new Dictionary<string, Pick>(StringComparer.Ordinal);
        var skipped = new List<string>();
        foreach (var resource in resources)
        {
            if (string.IsNullOrWhiteSpace(resource.Url) || !Path.GetExtension(Uri.UnescapeDataString(resource.Url)).Equals(".xlsx", StringComparison.OrdinalIgnoreCase))
            {
                skipped.Add($"'{resource.Name}' has no .xlsx file");
                continue;
            }

            var fileName = Uri.UnescapeDataString(resource.Url[(resource.Url.LastIndexOf('/') + 1)..]);
            var programme = ProgrammeOf(resource.Name) ?? ProgrammeOf(fileName);
            var cutOff = ParseCutOff(resource.Name ?? "") ?? ParseCutOff(fileName);
            if (programme is null || cutOff is null)
            {
                skipped.Add($"'{resource.Name}' ({fileName}) names no programme or no cut-off date");
                continue;
            }

            var pick = new Pick(resource.Url, cutOff, resource.LastModified ?? "");
            if (!best.TryGetValue(programme, out var current)
                || string.CompareOrdinal(cutOff.Text, current.CutOff.Text) > 0
                || (cutOff.Text == current.CutOff.Text && string.CompareOrdinal(pick.Modified, current.Modified) > 0))
            {
                best[programme] = pick;
            }
        }

        if (skipped.Count > 0)
        {
            issues.Info("source.resources_skipped", $"{skipped.Count} resources of the package are not used: {string.Join("; ", skipped)}.", PackageName);
        }

        return best.ToDictionary(p => p.Key, p => (p.Value.Url, p.Value.CutOff), StringComparer.Ordinal);
    }

    private static bool IsNumber(string cell, out double value) =>
        Numbers.TryParseFinite(cell.Trim(), out value);

    /// <summary>
    /// Reads the data sheet of a list: the sheet whose Romanian header row has a "Județ" column. Columns are found by their
    /// header text because the layout differs between programmes: SMIS code, county, locality (none in POIM), the first
    /// "Valoarea eligibilă" column (the EU funds) and the payments column (EU funds paid, the next column the national
    /// contribution paid). A data row has a SMIS code of 4 digits or more; header, numbering and "total" rows are not data.
    /// Public for tests.
    /// </summary>
    public static ProgrammeSheet ReadWorkbook(string programme, byte[] workbook, IssueLog issues)
    {
        foreach (var sheet in XlsReader.ReadSheets(workbook))
        {
            if (ReadRows(programme, sheet.Rows, issues) is { } read)
            {
                return read;
            }
        }

        throw new InvalidDataException($"{programme}: no sheet has a Romanian header row with a 'Județ' column.");
    }

    /// <summary>Reads the rows of one sheet, or null when it has no header row. Public for tests.</summary>
    public static ProgrammeSheet? ReadRows(string programme, IReadOnlyList<string[]> rows, IssueLog issues)
    {
        var headerAt = -1;
        for (var i = 0; i < Math.Min(rows.Count, 25) && headerAt < 0; i++)
        {
            if (rows[i].Any(c => NameNormalizer.Key(c).StartsWith("JUDET", StringComparison.Ordinal)))
            {
                headerAt = i;
            }
        }

        if (headerAt < 0)
        {
            return null;
        }

        var keys = rows[headerAt].Select(c => NameNormalizer.Key(c)).ToArray();
        int Find(Func<string, bool> test) => Array.FindIndex(keys, k => k.Length > 0 && test(k));
        var county = Find(k => k.StartsWith("JUDET", StringComparison.Ordinal));
        var locality = Find(k => k.StartsWith("LOCALITATE", StringComparison.Ordinal));
        var smis = Find(k => k.Contains("SMIS", StringComparison.Ordinal));
        var eu = Find(k => k.StartsWith("VALOAREA ELIGIBIL", StringComparison.Ordinal));
        var paid = Find(k => k.StartsWith("PLATI", StringComparison.Ordinal));
        if (smis < 0 || eu < 0 || paid < 0)
        {
            throw new InvalidDataException($"{programme}: the header row lacks a SMIS code, 'Valoarea eligibilă' or 'Plăți' column.");
        }

        var header = rows.Take(headerAt).SelectMany(r => r).Select(c => c.Trim()).FirstOrDefault(c => c.StartsWith("Raportare cut-off", StringComparison.OrdinalIgnoreCase));
        var parsedHeader = header is null ? null : ParseCutOff(header)?.Text;
        var data = new List<ProjectRow>();
        var nonData = 0;
        for (var i = headerAt + 1; i < rows.Count; i++)
        {
            var cells = rows[i];
            string Cell(int c) => c >= 0 && c < cells.Length ? cells[c].Trim() : "";
            var code = Cell(smis);
            if (code.Length < 4 || !code.All(char.IsAsciiDigit))
            {
                nonData += cells.Any(c => c.Trim().Length > 0) ? 1 : 0;
                continue;
            }

            var euFunds = IsNumber(Cell(eu), out var e) ? e : 0;
            var payments = (IsNumber(Cell(paid), out var p1) ? p1 : 0) + (IsNumber(Cell(paid + 1), out var p2) ? p2 : 0);
            if (!IsNumber(Cell(eu), out _))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{programme}: project {code} has no EU funds value ('{Cell(eu)}'); counted with 0 lei.", code);
            }

            foreach (var column in new[] { paid, paid + 1 }.Where(c => Numbers.IsNonFinite(Cell(c))))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{programme}: project {code} has a payment value that is not a number ('{Cell(column)}'); counted with 0 lei.", code);
            }

            data.Add(new ProjectRow(code, Cell(county), Cell(locality), euFunds, payments));
        }

        return new ProgrammeSheet(data, locality >= 0, parsedHeader, nonData);
    }

    /// <summary>What happened to a project: placed on a UAT, or the reason it is on no place.</summary>
    public enum Fate
    {
        Placed,
        Duplicate,
        NoLocalityColumn,
        National,
        Regional,
        MultiCounty,
        CountyUnmatched,
        LocalityMissing,
        LocalityUnmatched,
    }

    private sealed class Tally
    {
        public int Projects { get; set; }

        public double Funds { get; set; }

        public double Paid { get; set; }

        public Dictionary<string, int> Samples { get; } = new(StringComparer.Ordinal);

        public void Add(ProjectRow row, string? sample = null)
        {
            Projects++;
            Funds += row.EuFunds;
            Paid += row.Paid;
            if (sample is not null && (Samples.Count < 400 || Samples.ContainsKey(sample)))
            {
                Samples[sample] = Samples.GetValueOrDefault(sample) + 1;
            }
        }
    }

    /// <summary>
    /// Places every programme's projects and returns the observations of the three indicators (UAT, county, country).
    /// Every project lands in exactly one <see cref="Fate"/>; the build report gets a line per programme with the counts and
    /// sums of each, which add up to the file's rows (duplicates by SMIS are the file's own repeats, kept out). Public for tests.
    /// </summary>
    public static List<Observation> Place(IReadOnlyList<ProgrammeFile> files, string period, BuildContext context, UatLocalities? localities = null)
    {
        var perUat = new Dictionary<string, (int Projects, double Funds, double Paid)>(StringComparer.Ordinal);
        var fuzzy = new HashSet<string>(StringComparer.Ordinal);
        foreach (var file in files)
        {
            var ledger = new Dictionary<Fate, Tally>();
            var seen = new HashSet<string>(StringComparer.Ordinal);
            var all = new Tally();
            foreach (var row in file.Sheet.Rows)
            {
                Tally For(Fate fate) => ledger.TryGetValue(fate, out var t) ? t : ledger[fate] = new Tally();
                if (!seen.Add(row.Smis))
                {
                    For(Fate.Duplicate).Add(row);
                    continue;
                }

                all.Add(row);
                var (fate, uat, sample) = Classify(row, file.Sheet.HasLocality, context, fuzzy, localities);
                For(fate).Add(row, sample);
                if (uat is not null)
                {
                    var current = perUat.GetValueOrDefault(uat.Id);
                    perUat[uat.Id] = (current.Projects + 1, current.Funds + row.EuFunds, current.Paid + row.Paid);
                }
            }

            Report(file, ledger, all, context.Issues);
        }

        var observations = new List<Observation>();
        foreach (var (id, v) in perUat.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            observations.Add(new Observation(Projects.Id, id, period, v.Projects));
            observations.Add(new Observation(Funds.Id, id, period, v.Funds));
            observations.Add(new Observation(Paid.Id, id, period, v.Paid));
        }

        foreach (var group in perUat.GroupBy(p => context.Geography.Matcher.ById(p.Key)!.ParentId!, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            observations.Add(new Observation(Projects.Id, group.Key, period, group.Sum(p => p.Value.Projects)));
            observations.Add(new Observation(Funds.Id, group.Key, period, group.Sum(p => p.Value.Funds)));
            observations.Add(new Observation(Paid.Id, group.Key, period, group.Sum(p => p.Value.Paid)));
        }

        var country = context.Geography.CountryCode;
        observations.Add(new Observation(Projects.Id, country, period, perUat.Values.Sum(v => v.Projects)));
        observations.Add(new Observation(Funds.Id, country, period, perUat.Values.Sum(v => v.Funds)));
        observations.Add(new Observation(Paid.Id, country, period, perUat.Values.Sum(v => v.Paid)));
        if (fuzzy.Count > 0)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"{fuzzy.Count} localities matched through the renamed-UAT list: {string.Join("; ", fuzzy.OrderBy(f => f, StringComparer.Ordinal).Take(20))}.", period);
        }

        return observations;
    }

    /// <summary>
    /// The county of a list's "Județ" cell: <see cref="Fate.Placed"/> with the county when it names one county, else why it
    /// names none (national, a development region, several counties, unmatched) with a sample for the report. Shared with
    /// <see cref="MipePoimCountyBuilder"/>. Public for tests.
    /// </summary>
    public static (Fate Fate, GeoEntity? County, string? Sample) ClassifyCounty(GeographyReference geography, string county)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(county);
        if (MatchCounty(geography, county) is { } match)
        {
            return (Fate.Placed, match, null);
        }

        var countyKey = NameNormalizer.KeyWithoutPrefix(county);
        if (NationalKeys.Contains(countyKey) || countyKey.StartsWith("NIVEL NATIONAL", StringComparison.Ordinal))
        {
            return (Fate.National, null, null);
        }

        if (RegionKeys.Contains(countyKey))
        {
            return (Fate.Regional, null, county);
        }

        return IsMultiCounty(geography, county) ? (Fate.MultiCounty, null, null) : (Fate.CountyUnmatched, null, $"'{county}'");
    }

    private static (Fate Fate, GeoEntity? Uat, string? Sample) Classify(ProjectRow row, bool hasLocality, BuildContext context, HashSet<string> fuzzy, UatLocalities? localities)
    {
        var (countyFate, county, countySample) = ClassifyCounty(context.Geography, row.County);
        if (county is null)
        {
            return (countyFate, null, countySample);
        }

        if (!hasLocality)
        {
            return (Fate.NoLocalityColumn, null, null);
        }

        if (NameNormalizer.Key(row.Locality).Length == 0)
        {
            return (Fate.LocalityMissing, null, county.Name);
        }

        var uat = MatchLocality(context, county, row.Locality, fuzzy, localities);
        return uat is not null ? (Fate.Placed, uat, null) : (Fate.LocalityUnmatched, null, $"{county.Name}: '{row.Locality}'");
    }

    /// <summary>
    /// The one place where a locality of a list is matched to a UAT of its county: by name through the shared matcher, and
    /// Bucharest's sectors to the municipality. With <paramref name="localities"/> (the build always passes them) a village
    /// or other locality of exactly one UAT goes to that UAT (the shared village-aware overload, ADR-0046); else it
    /// matches nothing and is reported.
    /// </summary>
    private static GeoEntity? MatchLocality(BuildContext context, GeoEntity county, string locality, HashSet<string> fuzzy, UatLocalities? localities)
    {
        var key = NameNormalizer.Key(locality);
        if (key.StartsWith("SECTOR", StringComparison.Ordinal))
        {
            return context.Geography.AtLevel(GeoLevels.Lau).FirstOrDefault(u => u.ParentId == county.Id && NameNormalizer.KeyWithoutPrefix(u.Name) == "BUCURESTI");
        }

        foreach (var candidate in LocalityCandidates(locality))
        {
            var match = UatNameMatcher.Resolve(context.Geography, county, candidate, localities);
            if (match.Uat is null)
            {
                continue;
            }

            if (match.Kind != UatMatchKind.Exact)
            {
                _ = fuzzy.Add($"'{candidate}' ({county.Name}) is {match.Uat.Id} ({match.Uat.Name}): {match.Detail}");
            }

            if (!string.Equals(candidate, locality, StringComparison.Ordinal))
            {
                _ = fuzzy.Add($"'{locality}' read as '{candidate}'");
            }

            return match.Uat;
        }

        return null;
    }

    [GeneratedRegex(@"\bTG\.?\s*(?=\p{L})", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase, 200)]
    private static partial Regex TargAbbreviation();

    [GeneratedRegex(@"\bRM\.?\s*(?=\p{L})", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase, 200)]
    private static partial Regex RamnicuAbbreviation();

    /// <summary>The text as written, then with "Tg."/"Rm." spelled out, then the part before a street address ("Drobeta-Turnu Severin, str. …").</summary>
    public static IEnumerable<string> LocalityCandidates(string locality)
    {
        var text = locality.Trim();
        yield return text;
        var spelled = RamnicuAbbreviation().Replace(TargAbbreviation().Replace(text, "Targu "), "Ramnicu ");
        if (!string.Equals(spelled, text, StringComparison.Ordinal))
        {
            yield return spelled;
        }

        // A street address after the locality is cut; a list of localities ("Aiud, Brașov, Sibiu") is never cut to its first.
        var comma = text.IndexOf(',', StringComparison.Ordinal);
        if (comma > 0 && StreetMarkers.Any(m => NameNormalizer.Key(text[(comma + 1)..]).StartsWith(m, StringComparison.Ordinal)))
        {
            yield return text[..comma].Trim();
        }
    }

    private static readonly string[] StreetMarkers = ["STR ", "STRADA ", "BD ", "BULEVARDUL ", "CALEA ", "NR "];

    /// <summary>The county of a text such as "BACAU", "Județul Mureș" or "DJ" (a vehicle-registration code), or null.</summary>
    private static GeoEntity? MatchCounty(GeographyReference geography, string text)
    {
        var key = NameNormalizer.KeyWithoutPrefix(text);
        if (key.Length == 0)
        {
            return null;
        }

        var name = CountyCodes.TryGetValue(key, out var code) ? code : text;
        var match = geography.Matcher.MatchName(GeoLevels.Nuts3, name);
        return match.IsMatch ? match.Entity : null;
    }

    /// <summary>True when a county text names two or more counties, written with separators or only spaces.</summary>
    private static bool IsMultiCounty(GeographyReference geography, string text)
    {
        var parts = text.Split([',', ';', '/', '&', '\n', '\r'], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length >= 2)
        {
            return true;
        }

        var tokens = NameNormalizer.Key(text).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return tokens.Count(t => geography.Matcher.MatchName(GeoLevels.Nuts3, t).IsMatch) >= 2;
    }

    private static void Report(ProgrammeFile file, Dictionary<Fate, Tally> ledger, Tally all, IssueLog issues)
    {
        string Lei(double v) => string.Create(CultureInfo.InvariantCulture, $"{v:N0}");
        var parts = new List<string>();
        var reportedProjects = 0;
        var reportedFunds = 0.0;
        var reportedPaid = 0.0;
        foreach (var fate in Enum.GetValues<Fate>().Where(f => f != Fate.Duplicate))
        {
            if (!ledger.TryGetValue(fate, out var t))
            {
                continue;
            }

            parts.Add($"{Describe(fate)}: {t.Projects} ({Lei(t.Funds)} lei EU funds, {Lei(t.Paid)} lei paid)");
            if (fate != Fate.Placed)
            {
                reportedProjects += t.Projects;
                reportedFunds += t.Funds;
                reportedPaid += t.Paid;
            }
        }

        var placed = ledger.GetValueOrDefault(Fate.Placed);
        var duplicates = ledger.GetValueOrDefault(Fate.Duplicate);
        issues.Info("eu_projects.programme",
            $"{file.Programme} (cut-off {file.CutOff.Text}, {file.Sheet.Rows.Count} rows with a SMIS code, {file.Sheet.NonDataRows} header or total rows skipped): {all.Projects} projects, {Lei(all.Funds)} lei EU funds, {Lei(all.Paid)} lei paid; placed on a UAT {placed?.Projects ?? 0} ({Lei(placed?.Funds ?? 0)} lei, {Lei(placed?.Paid ?? 0)} lei paid); not on any place {reportedProjects} ({Lei(reportedFunds)} lei, {Lei(reportedPaid)} lei paid)"
            + (duplicates is { Projects: > 0 } ? $"; {duplicates.Projects} repeated SMIS codes left out ({Lei(duplicates.Funds)} lei EU funds)" : "") + ". " + string.Join("; ", parts) + ".",
            file.Url);
        if (Math.Abs((placed?.Projects ?? 0) + reportedProjects - all.Projects) > 0 || Math.Abs((placed?.Funds ?? 0) + reportedFunds - all.Funds) > 0.5 || Math.Abs((placed?.Paid ?? 0) + reportedPaid - all.Paid) > 0.5)
        {
            issues.Error(IssueCodes.ValueOutOfRange, $"{file.Programme}: placed and reported projects do not add up to the file's rows.", file.Url);
        }

        foreach (var (fate, t) in ledger.Where(l => l.Key is not (Fate.Placed or Fate.Duplicate)).OrderBy(l => l.Key))
        {
            var samples = t.Samples.OrderByDescending(s => s.Value).ThenBy(s => s.Key, StringComparer.Ordinal).Take(12).Select(s => $"{s.Key} x{s.Value}");
            issues.Warning(fate is Fate.CountyUnmatched or Fate.LocalityUnmatched or Fate.LocalityMissing ? IssueCodes.GeoUnmatched : "eu_projects.not_on_a_place",
                $"{file.Programme}: {t.Projects} projects {Describe(fate)} ({Lei(t.Funds)} lei EU funds, {Lei(t.Paid)} lei paid) are not on any place; they stay out of the county and national values."
                + (t.Samples.Count > 0 ? $" Most frequent: {string.Join("; ", samples)}." : ""),
                file.Url);
        }
    }

    private static string Describe(Fate fate) => fate switch
    {
        Fate.Placed => "placed on a UAT",
        Fate.Duplicate => "repeated SMIS code",
        Fate.NoLocalityColumn => "in one county, the list has no locality column (POIM's are published per county in ro-eu-projects-poim-county)",
        Fate.National => "at national level",
        Fate.Regional => "in a development region",
        Fate.MultiCounty => "in several counties",
        Fate.CountyUnmatched => "whose county matches none",
        Fate.LocalityMissing => "with no locality",
        Fate.LocalityUnmatched => "whose locality is no UAT of the county (a village, or a name the matcher does not know)",
        _ => fate.ToString(),
    };
}
