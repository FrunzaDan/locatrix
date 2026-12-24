using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// One education unit of the school network, as read from the source workbook: for the list behind a count (ADR-0083)
/// also its long name, the legal entity ("PJ") it belongs to, its locality, street and number. Telephone, fax and e-mail
/// are never read.
/// </summary>
public sealed record SchoolUnit(
    string SchoolYear, string UnitId, string Siruta, string UnitType, string Status, string Ownership,
    string? Name = null, string? LegalEntity = null, string? Locality = null, string? Street = null, string? Number = null);

/// <summary>
/// Education units per municipality (UAT) from the Ministry of Education's school network ("rețeaua școlară") on
/// data.gov.ro. Each unit carries the SIRUTA code of its locality, which is mapped to its UAT. Only rows whose type
/// is "Unitate de învățământ" (schools, kindergartens, high schools… including attached structures) are counted;
/// clubs, inspectorates and resource centres are not. County and national values are sums of UAT counts.
/// </summary>
public sealed class SchoolNetworkBuilder(IRawStore raw) : IDatasetBuilder, IRomaniaSpecific
{
    private const string Organization = "ministerul-educatiei";
    private const string EducationUnitType = "UNITATE DE INVATAMANT";

    private static readonly string[] RequiredColumns =
        ["An", "Cod SIRUTA unitate", "Cod SIIIR unitate", "Tip unitate", "Statut unitate", "Forma proprietate"];

    /// <summary>Columns read for the list behind a count when the workbook has them (all of 2021–2026 do).</summary>
    private const string NameColumn = "Denumire lunga unitate";
    private const string LegalEntityColumn = "Denumire PJ";
    private const string LocalityColumn = "Localitate unitate";
    private const string StreetColumn = "Strada";
    private const string NumberColumn = "Numar";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    private static readonly IndicatorDefinition Units = new(
        "education_units", "Education units",
        "Schools, kindergartens, high schools and other education units in the school network, including structures attached to another school (public and private).",
        "units", Aggregation.Sum, 0, Derived);

    private static readonly IndicatorDefinition LegalEntities = new(
        "education_units_legal_entities", "Education units with legal personality",
        "Education units that are legal entities (\"PJ\"); attached structures (\"AR\") belong to one of them.",
        "units", Aggregation.Sum, 0, Derived);

    private static readonly IndicatorDefinition Private = new(
        "education_units_private", "Private education units",
        "Education units in private ownership.",
        "units", Aggregation.Sum, 0, Derived);

    public string DatasetId => "ro-school-network";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Units, LegalEntities, Private];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    /// <summary>The newest school network workbook on data.gov.ro, with its package and school year ("2025-2026").</summary>
    public static async Task<(CkanPackage Package, string Year, CkanResource Resource, RawFile File)> LatestAsync(IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(issues);
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var packages = await ckan.PackageSearchAsync("retea scolara", $"organization:{Organization}", rows: 50, ct);
        var latest = packages
            .Select(p => (Package: p, Year: SchoolYear.Of(p.Name) ?? SchoolYear.Of(p.Title)))
            .Where(p => p.Year is not null && p.Package.Resources.Any(IsXlsx))
            .OrderByDescending(p => p.Year, StringComparer.Ordinal)
            .FirstOrDefault();
        if (latest.Package is null)
        {
            throw new InvalidDataException($"No school network package with a school year in its name found for {Organization}.");
        }

        var resource = latest.Package.Resources.First(IsXlsx);
        issues.Info("source.edition", $"Using {latest.Package.Name} (school year {latest.Year}).", resource.Url);
        return (latest.Package, latest.Year!, resource, await raw.GetAsync("data-gov-ro", resource.Url, ct));
    }

    /// <summary>Whether a row is a school, kindergarten or high school: clubs, inspectorates and resource centres are not counted.</summary>
    public static bool IsEducationUnit(SchoolUnit unit)
    {
        ArgumentNullException.ThrowIfNull(unit);
        return Key(unit.UnitType) == EducationUnitType;
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var (package, year, resource, file) = await LatestAsync(raw, context.Issues, ct);
        var units = ParseUnits(XlsxReader.ReadFirstSheet(file.ReadAllBytes()), context.Issues);
        context.RowsRead = units.Count;
        var observations = Count(units, context.Geography, context.Issues);
        var items = Items(units, context.Geography);
        observations.AddRange(LevelSums.Derive(observations, context.Geography, context.Issues, context.Country.StatisticsOffice));

        var draft = new DatasetDraft(
            DatasetId,
            "School network: education units per municipality (UAT)",
            "Number of education units (schools, kindergartens, high schools and attached structures) in every municipality, town and commune, from the Ministry of Education's school network. County and national values are sums computed by Clar.",
            Categories.Education, ["education", "schools", "kindergartens", "uat"],
            [SourceRegistry.SchoolNetwork.Id, SirutaRegister.Source.Id], TemporalResolution.Snapshot, "Yearly (per school year)",
            DraftIndicators, [resource.Url], file.RetrievedAt, package.MetadataModified,
            [
                $"data.gov.ro package {package.Name}, school year {year}.",
                "Only rows of type \"Unitate de învățământ\" are counted; children's clubs, school sports clubs, school inspectorates, teacher-training houses and resource centres are not.",
                "Units are mapped to their UAT through the SIRUTA code of their locality.",
                "A UAT with no unit in the register has the value 0.",
                "Each count lists its units as the network names them, with the legal entity (\"PJ\") an attached structure (\"AR\") belongs to, its status, form of ownership, locality and street address; telephone, fax and e-mail are not published.",
            ]);

        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>
    /// The units behind every UAT's counts (ADR-0083), one record each, under every indicator that counts them: all
    /// education units, those with legal personality ("PJ"), the private ones. Units whose SIRUTA code matches no UAT
    /// are counted nowhere and listed nowhere (they are in the build report).
    /// </summary>
    public static List<ItemEntry> Items(IReadOnlyList<SchoolUnit> units, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(units);
        ArgumentNullException.ThrowIfNull(geography);
        var lists = new Dictionary<(string Indicator, string Uat, string Period), List<CountedItem>>();
        foreach (var unit in units.Where(u => Key(u.UnitType) == EducationUnitType))
        {
            if (geography.MunicipalityOf(unit.Siruta) is not { } uat || SchoolYear.Of(unit.SchoolYear) is not { } period)
            {
                continue;
            }

            var item = Item(unit);
            Add(Units.Id);
            if (Key(unit.Status) == "PJ")
            {
                Add(LegalEntities.Id);
            }

            if (Key(unit.Ownership) == "PRIVATA")
            {
                Add(Private.Id);
            }

            void Add(string indicator) =>
                (lists.TryGetValue((indicator, uat.Id, period), out var list) ? list : lists[(indicator, uat.Id, period)] = []).Add(item);
        }

        return [.. lists.Select(l => new ItemEntry(l.Key.Indicator, l.Key.Uat, l.Key.Period, l.Value))];
    }

    /// <summary>
    /// A unit as the list behind a count shows it: the network's long name (an institution's), the legal entity it is
    /// attached to (only for an attached structure, "AR"), its status in words (<see cref="StatusWord"/>), its form of
    /// ownership as written, its locality and street address; <c>Ref</c> = its SIIIR code.
    /// </summary>
    public static CountedItem Item(SchoolUnit unit)
    {
        ArgumentNullException.ThrowIfNull(unit);
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        void Set(string field, string? value)
        {
            if (Text(value) is { } text)
            {
                fields[field] = text;
            }
        }

        var name = Text(unit.Name);
        Set(ItemFields.Category, unit.Ownership);
        Set(ItemFields.Status, StatusWord(unit.Status));
        if (Key(unit.Status) != "PJ" && Text(unit.LegalEntity) is { } legalEntity && legalEntity != name)
        {
            Set(ItemFields.Operator, legalEntity);
        }

        Set(ItemFields.Locality, unit.Locality);
        Set(ItemFields.Address, string.Join(' ', new[] { Text(unit.Street), Text(unit.Number) }.OfType<string>()));
        return new CountedItem(name, fields.Count > 0 ? fields : null, Ref: Text(unit.UnitId));
    }

    /// <summary>The network's status codes in words the web app has in both languages; another status stays as written.</summary>
    private static string StatusWord(string status) => Key(status) switch
    {
        "PJ" => "legal entity",
        "AR" => "attached structure",
        _ => status,
    };

    /// <summary>A cell's text, trimmed; null when it is blank or a placeholder ("-").</summary>
    private static string? Text(string? cell) => string.IsNullOrWhiteSpace(cell) || cell.Trim() == "-" ? null : cell.Trim();

    /// <summary>Reads education units from the workbook rows; the header row is found by its column names.</summary>
    public static IReadOnlyList<SchoolUnit> ParseUnits(IReadOnlyList<string[]> rows, IssueLog issues)
    {
        var headerIndex = -1;
        for (var i = 0; i < Math.Min(rows.Count, 20) && headerIndex < 0; i++)
        {
            if (rows[i].Any(c => Key(c) == Key("Cod SIRUTA unitate")))
            {
                headerIndex = i;
            }
        }

        if (headerIndex < 0)
        {
            throw new InvalidDataException("School network: header row with 'Cod SIRUTA unitate' not found.");
        }

        var header = rows[headerIndex].Select(Key).ToArray();
        var missing = RequiredColumns.Where(c => !header.Contains(Key(c))).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"School network schema changed; missing columns: {string.Join(", ", missing)}");
        }

        int Col(string name) => Array.IndexOf(header, Key(name));
        var (iYear, iSiruta, iId, iType, iStatus, iOwner) =
            (Col("An"), Col("Cod SIRUTA unitate"), Col("Cod SIIIR unitate"), Col("Tip unitate"), Col("Statut unitate"), Col("Forma proprietate"));
        var (iName, iEntity, iLocality, iStreet, iNumber) =
            (Col(NameColumn), Col(LegalEntityColumn), Col(LocalityColumn), Col(StreetColumn), Col(NumberColumn));

        string Cell(string[] row, int index) => index >= 0 && index < row.Length ? row[index].Trim() : "";
        string? Optional(string[] row, int index) => Cell(row, index) is { Length: > 0 } text ? text : null;

        var units = new List<SchoolUnit>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows.Skip(headerIndex + 1))
        {
            if (row.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            var unit = new SchoolUnit(Cell(row, iYear), Cell(row, iId), Cell(row, iSiruta), Cell(row, iType), Cell(row, iStatus), Cell(row, iOwner),
                Optional(row, iName), Optional(row, iEntity), Optional(row, iLocality), Optional(row, iStreet), Optional(row, iNumber));
            if (unit.UnitId.Length > 0 && !seen.Add(unit.UnitId))
            {
                issues.Warning(IssueCodes.DuplicateObservation, $"Unit {unit.UnitId} is listed more than once; counted once.");
                continue;
            }

            units.Add(unit);
        }

        return units;
    }

    /// <summary>Counts education units per UAT. Every UAT gets a value (0 when it has no unit in the register).</summary>
    public static List<Observation> Count(IReadOnlyList<SchoolUnit> units, GeographyReference geography, IssueLog issues)
    {
        var educationUnits = units.Where(u => Key(u.UnitType) == EducationUnitType).ToList();
        var years = educationUnits.Select(u => u.SchoolYear).Distinct(StringComparer.Ordinal).ToList();
        if (years.Count != 1 || SchoolYear.Of(years[0]) is not { } period)
        {
            throw new InvalidDataException($"School network: expected one school year, found [{string.Join(", ", years)}].");
        }

        var counts = new Dictionary<(string Indicator, string Geo), int>();
        var unmatched = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var unit in educationUnits)
        {
            var uat = geography.MunicipalityOf(unit.Siruta);
            if (uat is null)
            {
                unmatched[unit.Siruta] = unmatched.GetValueOrDefault(unit.Siruta) + 1;
                continue;
            }

            Increment(Units.Id, uat.Id);
            if (Key(unit.Status) == "PJ")
            {
                Increment(LegalEntities.Id, uat.Id);
            }

            if (Key(unit.Ownership) == "PRIVATA")
            {
                Increment(Private.Id, uat.Id);
            }
        }

        foreach (var (siruta, n) in unmatched)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"{n} unit(s) with SIRUTA code '{siruta}' match no UAT in the SIRUTA edition; not counted.");
        }

        issues.Info("schools.summary",
            $"{educationUnits.Count} education units ({units.Count - educationUnits.Count} other rows not counted), {unmatched.Values.Sum()} unmatched.");

        var observations = new List<Observation>();
        foreach (var uat in geography.AtLevel(GeoLevels.Lau))
        {
            foreach (var indicator in new[] { Units, LegalEntities, Private })
            {
                observations.Add(new Observation(indicator.Id, uat.Id, period, counts.GetValueOrDefault((indicator.Id, uat.Id))));
            }
        }

        return observations;

        void Increment(string indicator, string geo) => counts[(indicator, geo)] = counts.GetValueOrDefault((indicator, geo)) + 1;
    }

    private static bool IsXlsx(CkanResource r) =>
        string.Equals(r.Format, "XLSX", StringComparison.OrdinalIgnoreCase)
        || r.Url.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase);

    private static string Key(string text) => NameNormalizer.Key(text);

}
