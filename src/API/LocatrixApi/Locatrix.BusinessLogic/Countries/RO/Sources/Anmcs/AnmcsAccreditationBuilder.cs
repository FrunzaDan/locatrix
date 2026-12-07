using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anmcs;

/// <summary>
/// Hospitals by accreditation category per county from the yearly lists of the National Authority for Quality Management
/// in Health (ANMCS) on data.gov.ro, packages <c>acreditarea-unitatilor-sanitare[-YYYY]</c> (December 2018, 2020–2025;
/// the .xlsx resource is read, the CSVs' text encoding is broken). Two verified layouts (2026-12-04):
/// <list type="bullet">
/// <item>2018–2022, "USP ciclul II": every hospital of the multi-year accreditation plan, one numbered row each, with its
/// county ("Judet") and its cycle II status ("Acreditare ciclul II": "Categoria II Acreditat cu recomandări", "În proces de
/// evaluare", "Retras", …);</item>
/// <item>2023–2025, the list of hospitals placed in an accreditation category ("Categoria de acreditare": "II - ACREDITAT CU
/// RECOMANDĂRI", "a III-a acreditat cu rezerve", …), numbered rows grouped under competence-class headings.</item>
/// </list>
/// Only the county and the status are read; names serve the duplicate check and are never published. Addresses are free
/// text (a third to half without a locality) and the 2023–2025 lists have none, so there is no municipality level.
/// </summary>
public sealed partial class AnmcsAccreditationBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Organisation = "autoritatea-nationala-de-managament-al-calitatii-in-sanatate";

    public const string PackagePrefix = "acreditarea-unitatilor-sanitare";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Country];

    /// <summary>The categories of the second accreditation cycle (ANMCS Order 10/2018) the lists use, II–VI, with the words that name them.</summary>
    public static IReadOnlyList<(int Category, string Words, IndicatorDefinition Indicator)> AccreditationCategories { get; } =
    [
        (2, "RECOMANDARI", Indicator("ii", "Hospitals accredited with recommendations (category II)", "accredited with recommendations (\"acreditat cu recomandări\")")),
        (3, "REZERVE", Indicator("iii", "Hospitals accredited with reservations (category III)", "accredited with reservations (\"acreditat cu rezerve\")")),
        (4, "INCREDERE REDUSA", Indicator("iv", "Hospitals accredited with reduced confidence (category IV)", "accredited with reduced confidence (\"acreditat cu încredere redusă\")")),
        (5, "PRELUNGIRE", Indicator("v", "Hospitals with an extended accreditation process (category V)", "given a decision to extend the accreditation process (\"decizie de prelungire a procesului de acreditare\")")),
        (6, "NEACREDITAT", Indicator("vi", "Hospitals not accredited (category VI)", "not accredited (\"neacreditat\")")),
    ];

    public static readonly IndicatorDefinition Categorised = new(
        "hospitals_with_category", "Hospitals with an accreditation category",
        "Hospitals placed in one of the accreditation categories II–VI of the second accreditation cycle, as listed by ANMCS in December of the year. Computed by Locatrix as the sum of the categories.",
        "hospitals", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition InProcess = new(
        "hospitals_in_accreditation", "Hospitals in the accreditation process (no category yet)",
        "Hospitals of ANMCS's multi-year accreditation plan whose second-cycle evaluation was under way in December of the year (\"în proces de evaluare\", \"evaluat și în curs de acreditare\"). Only the 2018–2022 lists include them.",
        "hospitals", Aggregation.Sum, 0, Derived);

    /// <summary>County spellings in the lists that no general alias covers (checked 2026-12-04), each reported when used.</summary>
    private static readonly Dictionary<string, string> Misspellings = new(StringComparer.Ordinal)
    {
        ["CARS SEVERIN"] = "Caraș-Severin",
    };

    public string DatasetId => "ro-anmcs-hospital-accreditation";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [.. AccreditationCategories.Select(c => c.Indicator), Categorised, InProcess];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    private static IndicatorDefinition Indicator(string numeral, string name, string words) => new(
        $"hospitals_category_{numeral}", name,
        $"Hospitals {words} in the second accreditation cycle, as listed by ANMCS in December of the year.",
        "hospitals", Aggregation.Sum, 0, Derived);

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var packages = (await ckan.PackageSearchAsync("", $"organization:{Organisation}", 100, ct))
            .Where(p => p.Name.StartsWith(PackagePrefix, StringComparison.Ordinal))
            .OrderBy(p => p.Name, StringComparer.Ordinal)
            .ToList();
        var observations = new List<Observation>();
        var urls = new List<string>();
        var sources = new SortedSet<string>(StringComparer.Ordinal);
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        var periods = new HashSet<string>(StringComparer.Ordinal);
        foreach (var package in packages)
        {
            var source = SourceOf(package.LicenseId);
            if (source is null)
            {
                context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"{package.Name} is under '{package.LicenseId ?? "no licence"}', not CC BY 4.0 or OGL-ROU-1.0; not read.");
                continue;
            }

            var resource = package.Resources.FirstOrDefault(r => Path.GetExtension(Uri.UnescapeDataString(r.Url)).Equals(".xlsx", StringComparison.OrdinalIgnoreCase));
            if (resource is null)
            {
                context.Issues.Warning(IssueCodes.SourceMissingResource, $"{package.Name} has no .xlsx resource; not read.");
                continue;
            }

            var period = YearOf(resource.Name) ?? YearOf(Uri.UnescapeDataString(resource.Url)) ?? YearOf(package.Title);
            if (period is null)
            {
                context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"No year in '{resource.Name}' ({package.Name}); not read.", resource.Url);
                continue;
            }

            if (!periods.Add(period))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one accreditation list for December {period}; {package.Name} skipped.", period);
                continue;
            }

            var file = await context.Raw.GetAsync(source.Id, resource.Url, ct);
            urls.Add(resource.Url);
            sources.Add(source.Id);
            retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
            updated = string.CompareOrdinal(package.MetadataModified, updated) > 0 ? package.MetadataModified : updated;
            var sheet = XlsReader.ReadSheets(file.ReadAllBytes()).FirstOrDefault(s => HeaderRow(s.Rows) >= 0)
                ?? throw new InvalidDataException($"Accreditation list {period} ({package.Name}): no sheet with a 'Nr. crt.' header.");
            observations.AddRange(ReadList(sheet.Rows, period, context));
        }

        if (observations.Count == 0)
        {
            throw new InvalidDataException($"No accreditation list read from the packages {PackagePrefix}* of {Organisation}.");
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Hospital accreditation categories by county (ANMCS)",
            "Hospitals by accreditation category of the second accreditation cycle, by county, from the lists the National Authority for Quality Management in Health (ANMCS) publishes every December on data.gov.ro. Public and private hospitals are both listed.",
            Categories.Health, ["health", "hospitals", "accreditation", "quality", "county"],
            [.. sources], TemporalResolution.Annual, "Yearly (lists of December; none for 2019)",
            DraftIndicators,
            urls, retrievedAt, updated,
            [
                "Categories of the second accreditation cycle (ANMCS Order 10/2018) as the lists word them: II accredited with recommendations, III accredited with reservations, IV accredited with reduced confidence, V decision to extend the accreditation process, VI not accredited. No list places a hospital in category I.",
                "2018–2022: ANMCS's list of every hospital in the multi-year accreditation plan with its second-cycle status, including those still being evaluated (\"hospitals in the accreditation process\") and, in 2018 and 2020, a few withdrawn or dissolved, which are not counted. 2023–2025: the list of hospitals placed in an accreditation category (published in Monitorul Oficial); hospitals still being evaluated are not in it.",
                "A hospital is counted in the county the list gives; a hospital listed twice in the same county is counted twice, as listed, and reported. The national value is the sum of the counties.",
                "The 2018 status \"V\" (no words) is counted as category V. The 2018 list is under OGL-ROU-1.0, the others under CC BY 4.0.",
                "There is no municipality level: the addresses are free text, often without the locality, and the 2023–2025 lists have none.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    private static SourceInfo? SourceOf(string? ckanLicence) =>
        string.Equals(ckanLicence, SourceRegistry.CkanCcBy40, StringComparison.OrdinalIgnoreCase) ? SourceRegistry.AnmcsAccreditation
        : string.Equals(ckanLicence, SourceRegistry.CkanOglRou10, StringComparison.OrdinalIgnoreCase) ? SourceRegistry.AnmcsAccreditationOgl
        : null;

    /// <summary>"ANMCS-Acreditare-Unitati-Sanitare-dec2025.xlsx", "… cu paturi decembrie 2020" → the year; null without one.</summary>
    public static string? YearOf(string? text) =>
        text is not null && DecemberRegex().Match(text) is { Success: true } match ? match.Groups["year"].Value : null;

    /// <summary>The index of the header row ("Nr. crt." in the first column), or -1.</summary>
    public static int HeaderRow(IReadOnlyList<string[]> rows)
    {
        for (var r = 0; r < Math.Min(rows.Count, 10); r++)
        {
            if (rows[r].Length > 0 && NameNormalizer.Key(rows[r][0]) == "NR CRT")
            {
                return r;
            }
        }

        return -1;
    }

    /// <summary>What a status cell says.</summary>
    public enum StatusKind
    {
        Unknown,
        Category,
        InProcess,
        Withdrawn,
    }

    /// <summary>A status cell read: its kind, the category (2–6) and whether the category was a bare numeral without words.</summary>
    public sealed record Status(StatusKind Kind, int Category = 0, bool BareNumeral = false);

    /// <summary>
    /// Reads a status cell: "Categoria II Acreditat cu recomandări", "a III-a \nacreditat cu rezerve", "IV- ACREDITAT CU
    /// ÎNCREDERE REDUSĂ", "V" (2018), "A V-A" (2023–2025) are categories, checked against their words when there are some;
    /// "În proces de evaluare", "Evaluat și în curs de acreditare", "Unitate aflata in proces de acreditare" are in process;
    /// "Retras" and "Desființat - …" are withdrawn. Anything else is unknown. Public for tests.
    /// </summary>
    public static Status ParseStatus(string text)
    {
        var key = NameNormalizer.Key(text);
        if (key.StartsWith("CATEGORIA ", StringComparison.Ordinal))
        {
            key = key["CATEGORIA ".Length..];
        }

        if (CategoryRegex().Match(key) is { Success: true } match)
        {
            var category = match.Groups["numeral"].Value switch
            {
                "I" => 1,
                "II" => 2,
                "III" => 3,
                "IV" => 4,
                "V" => 5,
                _ => 6,
            };
            var rest = match.Groups["rest"].Value.Trim();
            if (rest.Length == 0)
            {
                return new Status(StatusKind.Category, category, BareNumeral: true);
            }

            var expected = AccreditationCategories.FirstOrDefault(c => c.Category == category).Words;
            return expected is not null && rest.Contains(expected, StringComparison.Ordinal) ? new Status(StatusKind.Category, category) : new Status(StatusKind.Unknown);
        }

        if (key.Contains("PROCES DE EVALUARE", StringComparison.Ordinal) || key.Contains("PROCES DE ACREDITARE", StringComparison.Ordinal)
            || key.Contains("IN CURS DE ACREDITARE", StringComparison.Ordinal))
        {
            return new Status(StatusKind.InProcess);
        }

        return key.StartsWith("RETRAS", StringComparison.Ordinal) || key.StartsWith("DESFIINTAT", StringComparison.Ordinal)
            ? new Status(StatusKind.Withdrawn)
            : new Status(StatusKind.Unknown);
    }

    /// <summary>
    /// Counts one list (rows as <see cref="XlsReader"/> returns them) per county and category, plus the national sums.
    /// Every county gets a value for every indicator the list's layout has (0 when it has no such hospital). Public for tests.
    /// </summary>
    public static List<Observation> ReadList(IReadOnlyList<string[]> rows, string period, BuildContext context)
    {
        var header = HeaderRow(rows);
        if (header < 0)
        {
            throw new InvalidDataException($"Accreditation list {period}: header 'Nr. crt.' not found.");
        }

        string Key(int column) => NameNormalizer.Key(rows[header][column]);
        var columns = Enumerable.Range(0, rows[header].Length).ToList();
        var nameColumn = columns.FindIndex(c => Key(c) == "NUME" || Key(c).StartsWith("DENUMIREA UNITATII", StringComparison.Ordinal));
        var countyColumn = columns.FindIndex(c => Key(c) is "JUDET" or "JUDETUL");
        var cycleTwo = columns.FindIndex(c => Key(c) == "ACREDITARE CICLUL II");
        var statusColumn = cycleTwo >= 0 ? cycleTwo : columns.FindIndex(c => Key(c) == "CATEGORIA DE ACREDITARE");
        if (nameColumn < 0 || countyColumn < 0 || statusColumn < 0)
        {
            throw new InvalidDataException($"Accreditation list {period}: columns name / county / 'Acreditare ciclul II' or 'Categoria de acreditare' not found.");
        }

        var counties = context.Geography.Matcher.Entities.Where(e => e.Level == GeoLevels.Nuts3).Select(e => e.Id).ToList();
        var counts = new Dictionary<(string Geo, string Indicator), int>();
        var numbers = new List<int>();
        var names = new Dictionary<(string Geo, string Name), int>();
        var withdrawn = 0;
        var bare = 0;
        var unknown = new List<string>();
        foreach (var row in rows.Skip(header + 1))
        {
            string Cell(int column) => column < row.Length ? row[column].Trim() : "";
            if (!Numbers.TryParseFinite(Cell(0), out var number) || Cell(nameColumn).Length == 0)
            {
                // Competence-class headings, the legend, blank rows.
                continue;
            }

            context.RowsRead++;
            numbers.Add((int)number);
            if (MatchCounty(context, Cell(countyColumn), period) is not { } geoId)
            {
                continue;
            }

            var status = ParseStatus(Cell(statusColumn));
            string? indicator = status.Kind switch
            {
                StatusKind.Category => AccreditationCategories.FirstOrDefault(c => c.Category == status.Category).Indicator?.Id,
                StatusKind.InProcess => InProcess.Id,
                _ => null,
            };
            if (status.Kind == StatusKind.Withdrawn)
            {
                withdrawn++;
                continue;
            }

            if (indicator is null)
            {
                unknown.Add($"{(int)number}: '{Cell(statusColumn).ReplaceLineEndings(" ")}'");
                continue;
            }

            bare += status.BareNumeral ? 1 : 0;
            counts[(geoId, indicator)] = counts.GetValueOrDefault((geoId, indicator)) + 1;
            var name = (geoId, NameNormalizer.Key(Cell(nameColumn)));
            names[name] = names.GetValueOrDefault(name) + 1;
        }

        ReportList(context, period, numbers, names, withdrawn, bare, unknown);
        var indicators = AccreditationCategories.Select(c => c.Indicator.Id).Concat(cycleTwo >= 0 ? [InProcess.Id] : []).ToList();
        var country = context.Geography.CountryCode;
        var result = new List<Observation>();
        foreach (var indicator in indicators.Append(Categorised.Id))
        {
            foreach (var county in counties)
            {
                var value = indicator == Categorised.Id
                    ? AccreditationCategories.Sum(c => counts.GetValueOrDefault((county, c.Indicator.Id)))
                    : counts.GetValueOrDefault((county, indicator));
                result.Add(new Observation(indicator, county, period, value));
            }

            result.Add(new Observation(indicator, country, period, result.Where(o => o.IndicatorId == indicator && o.Period == period).Sum(o => o.Value)));
        }

        return result;
    }

    private static void ReportList(BuildContext context, string period, List<int> numbers, Dictionary<(string Geo, string Name), int> names, int withdrawn, int bare, List<string> unknown)
    {
        if (numbers.Count == 0)
        {
            throw new InvalidDataException($"Accreditation list {period}: no numbered hospital rows.");
        }

        // The list's own count is its last row number: gaps and repeats are reported.
        var missing = Enumerable.Range(1, numbers.Max()).Except(numbers).ToList();
        var repeated = numbers.GroupBy(n => n).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (missing.Count > 0 || repeated.Count > 0)
        {
            context.Issues.Info("source.numbering", $"{numbers.Count} hospital rows numbered up to {numbers.Max()}: numbers missing {string.Join(", ", missing)}{(repeated.Count > 0 ? $"; repeated {string.Join(", ", repeated)}" : "")}.", period);
        }

        foreach (var ((geo, name), count) in names.Where(n => n.Value > 1))
        {
            context.Issues.Warning(IssueCodes.DuplicateObservation, $"'{name}' is listed {count} times in {geo} (two units, or an older decision kept in the list); counted as listed.", period);
        }

        if (withdrawn > 0)
        {
            context.Issues.Info("source.withdrawn", $"{withdrawn} hospitals marked withdrawn (\"Retras\") or dissolved (\"Desființat\") are not counted.", period);
        }

        if (bare > 0)
        {
            context.Issues.Info("source.category_without_words", $"{bare} statuses give only the category's numeral (\"V\", \"A V-A\"); counted in that category.", period);
        }

        if (unknown.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{unknown.Count} statuses are not a category II–VI with its words, nor in process or withdrawn; not counted: {string.Join("; ", unknown)}.", period);
        }
    }

    private static string? MatchCounty(BuildContext context, string name, string period)
    {
        if (Misspellings.TryGetValue(NameNormalizer.Key(name), out var corrected))
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{name}' read as {corrected} (misspelt in the list).", period);
            name = corrected;
        }

        return CountySeries.MatchCounty(context, name, period);
    }

    [GeneratedRegex(@"dec(embrie)?[\s_-]*(?<year>20\d{2})", RegexOptions.IgnoreCase)]
    private static partial Regex DecemberRegex();

    [GeneratedRegex(@"^(A )?(?<numeral>VI|IV|V|III|II|I)( A)?(?<rest>( .*)?)$")]
    private static partial Regex CategoryRegex();
}
