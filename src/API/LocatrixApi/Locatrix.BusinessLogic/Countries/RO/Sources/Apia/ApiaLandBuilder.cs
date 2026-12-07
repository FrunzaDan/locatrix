using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Apia;

/// <summary>One yearly APIA layer: the data.gov.ro package that holds it and its year.</summary>
public sealed record ApiaPackage(string Year, string Name);

/// <summary>
/// Agricultural land per UAT from an APIA LPIS layer on data.gov.ro (CC BY 4.0; ADR-0049): each yearly shapefile zip
/// (1.0–1.6 GB) is downloaded once, reduced from its .dbf alone to hectares per SIRUTA code and land-use code, and the
/// reduction cached under <c>data/raw/_computed/&lt;dataset-id&gt;</c> (<see cref="ReducedCache"/>). A SIRUTA code that is
/// a village is rolled up to its UAT (SIRUTA's parent); codes that match no UAT, and rows without a SIRUTA or an area, are
/// reported with their area, never spread. The uses are APIA's codes TA (arable land), PP (permanent grassland) and CP
/// (permanent crops); every other code goes to "other use codes", reported one by one. County and national values are
/// sums of the UATs. Areas, neither better nor worse.
/// </summary>
public abstract class ApiaLandBuilder(IComputeCache? cache) : IDatasetBuilder, IRomaniaSpecific
{
    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    private static readonly string CodeHash = StepCode.Hash(ApiaLandReader.CodePaths);

    private const long LargeFileBytes = 500L * 1024 * 1024;

    public abstract string DatasetId { get; }

    /// <summary>Total, then TA, PP, CP and other codes (parts of the total, ADR-0048 full bars).</summary>
    protected abstract IReadOnlyList<IndicatorDefinition> Indicators { get; }

    protected abstract IReadOnlyList<ApiaPackage> Packages { get; }

    protected abstract ApiaLayout Layout { get; }

    protected abstract string Title { get; }

    protected abstract string Description { get; }

    protected abstract IReadOnlyList<string> Tags { get; }

    protected abstract IReadOnlyList<string> Notes { get; }

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    /// <summary>The indicators of a dataset: the total and its four parts, ids <c>&lt;prefix&gt;_total_ha</c>, … .</summary>
    protected static IReadOnlyList<IndicatorDefinition> Define(string prefix, string what, string whatTitle)
    {
        var total = $"{prefix}_total_ha";
        IndicatorDefinition Part(string suffix, string name, string description) =>
            new IndicatorDefinition($"{prefix}_{suffix}_ha", name, description, "ha", Aggregation.Sum, 2, CountyAndCountry) with { PartOf = total };
        return
        [
            new IndicatorDefinition(total, $"{whatTitle}: all uses",
                $"Hectares of {what} in the municipality (UAT), every land-use code; county and national values are sums of the UATs.",
                "ha", Aggregation.Sum, 2, CountyAndCountry),
            Part("arable", $"{whatTitle}: arable land (TA)", $"Hectares of {what} with APIA's land-use code TA, arable land (annual crops and fallow land)."),
            Part("grassland", $"{whatTitle}: permanent grassland (PP)", $"Hectares of {what} with APIA's land-use code PP, permanent grassland and pasture (grass for five years or more)."),
            Part("permanent_crops", $"{whatTitle}: permanent crops (CP)", $"Hectares of {what} with APIA's land-use code CP, permanent crops (orchards, vineyards, fruit bushes)."),
            Part("other", $"{whatTitle}: other use codes", $"Hectares of {what} with a land-use code other than TA, PP and CP; APIA's description of the layer does not explain these codes (the build report lists each with its area)."),
        ];
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var files = new List<(ApiaPackage Package, CkanPackage Ckan, RawFile File)>();
        foreach (var package in Packages)
        {
            var info = await ckan.PackageShowAsync(package.Name, ct);
            CountySeries.RequireLicence(info, SourceRegistry.CkanCcBy40);
            var zips = info.Resources.Where(r => (r.Format ?? "").Contains("zip", StringComparison.OrdinalIgnoreCase)
                || Path.GetExtension(Uri.UnescapeDataString(r.Url)).Equals(".zip", StringComparison.OrdinalIgnoreCase)).ToList();
            if (zips.Count != 1)
            {
                throw new InvalidDataException($"{package.Name} has {zips.Count} zip resources; expected one.");
            }

            var file = await context.Raw.GetAsync(SourceRegistry.Apia.Id, zips[0].Url, ct);
            files.Add((package, info, file));
            var bytes = new FileInfo(file.Path).Length;
            if (bytes > LargeFileBytes)
            {
                // ADR-0049: raw files over 500 MB are listed, so a fresh machine knows what it downloads.
                context.Issues.Info("source.large_file", string.Create(CultureInfo.InvariantCulture,
                    $"Large source file {Path.GetFileName(new Uri(file.Url).LocalPath)} ({package.Name}): {bytes:N0} bytes, last modified {file.LastModified ?? "unknown"}, downloaded {file.RetrievedAt:yyyy-MM-dd}."), file.Url);
            }
        }

        var key = ReducedCache.Key(CodeHash, files.Select(f => $"{f.File.Sha256} {Layout}"));
        var reductions = ReducedCache.GetOrCompute(cache, DatasetId, key, () => new ApiaReductions(
        [
            .. files.Select(f =>
            {
                using var zip = f.File.OpenRead();
                return ApiaLandReader.ReduceZip(zip, Layout, f.File.Sha256);
            }),
        ]), context.Issues);

        var observations = new List<Observation>();
        foreach (var (package, _, file) in files)
        {
            var reduction = reductions.Files.FirstOrDefault(r => r.Sha256 == file.Sha256)
                ?? throw new InvalidDataException($"The reduction of {package.Name} is missing from the cache entry.");
            observations.AddRange(Observe(reduction, package.Year, Indicators, context));
        }

        var draft = new DatasetDraft(
            DatasetId, Title, Description, Categories.Land, Tags,
            [SourceRegistry.Apia.Id, SirutaRegister.Source.Id],
            files.Count > 1 ? TemporalResolution.Annual : TemporalResolution.Snapshot,
            "Yearly (a new layer per year)",
            Indicators,
            [.. files.Select(f => f.File.Url)],
            files.Max(f => f.File.RetrievedAt),
            files.Select(f => f.Ckan.MetadataModified).Where(m => m is { Length: >= 10 }).Select(m => m![..10]).Max(StringComparer.Ordinal),
            Notes);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The observations of one year: every UAT (0 when the layer has no row for it), its county and the country; the
    /// layer's problems go to the issue log with their areas. Public for tests.
    /// </summary>
    public static List<Observation> Observe(ApiaReduction reduction, string year, IReadOnlyList<IndicatorDefinition> indicators, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(reduction);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(context);
        var geography = context.Geography;
        var issues = context.Issues;
        context.RowsRead += (int)Math.Min(int.MaxValue - context.RowsRead, reduction.Rows);
        var parts = indicators.Count;
        var byUat = new Dictionary<string, double[]>(StringComparer.Ordinal);
        var unmatched = new List<(string Siruta, double Hectares)>();
        var villages = 0;
        double villageHectares = 0;
        foreach (var (siruta, uses) in reduction.HectaresBySiruta)
        {
            var hectares = uses.Values.Sum();
            if (geography.MunicipalityOf(siruta) is not { } uat)
            {
                unmatched.Add((siruta, hectares));
                continue;
            }

            if (uat.Codes.Code(RomanianCodes.Siruta) != siruta)
            {
                villages++;
                villageHectares += hectares;
            }

            if (!byUat.TryGetValue(uat.Id, out var values))
            {
                values = new double[parts];
                byUat[uat.Id] = values;
            }

            foreach (var (use, ha) in uses)
            {
                values[0] += ha;
                values[PartOf(use)] += ha;
            }
        }

        var context0 = $"{reduction.Table} ({year})";
        foreach (var (siruta, hectares) in unmatched.OrderByDescending(u => u.Hectares))
        {
            issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{reduction.Table} ({year}): SIRUTA {siruta} is neither a UAT nor a village of one in the register; {hectares:N2} ha not on any place."), context0);
        }

        foreach (var (raw, tally) in reduction.NoSiruta.OrderByDescending(p => p.Value.Hectares))
        {
            issues.Warning(IssueCodes.ValueInvalid, string.Create(CultureInfo.InvariantCulture,
                $"{reduction.Table} ({year}): {tally.Rows:N0} rows with SIRUTA '{raw}' (not a code); {tally.Hectares:N2} ha not on any place."), context0);
        }

        foreach (var (siruta, rows) in reduction.NoArea.OrderByDescending(p => p.Value))
        {
            issues.Warning(IssueCodes.ValueInvalid, string.Create(CultureInfo.InvariantCulture,
                $"{reduction.Table} ({year}): {rows:N0} rows of SIRUTA {siruta} have no readable area; left out."), context0);
        }

        if (villages > 0)
        {
            issues.Info("geo.village_rolled_up", string.Create(CultureInfo.InvariantCulture,
                $"{reduction.Table} ({year}): {villages} SIRUTA codes are villages, rolled up to their UATs ({villageHectares:N2} ha)."), context0);
        }

        if (reduction.DeletedRows > 0)
        {
            issues.Info("source.deleted_rows", string.Create(CultureInfo.InvariantCulture,
                $"{reduction.Table} ({year}): {reduction.DeletedRows:N0} rows flagged deleted in the attribute table; skipped."), context0);
        }

        var all = reduction.Uses.Values.Sum(u => u.Hectares);
        var placed = byUat.Values.Sum(v => v[0]);
        issues.Info("source.use_codes", string.Create(CultureInfo.InvariantCulture,
            $"{reduction.Table} ({year}): {reduction.Rows:N0} rows, {all:N2} ha; by use code: {string.Join(", ", reduction.Uses.OrderByDescending(u => u.Value.Hectares).Select(u => $"{u.Key} {u.Value.Hectares:N2} ha ({u.Value.Rows:N0} rows)"))}. On UATs: {placed:N2} ha; not on any place: {all - placed:N2} ha."), context0);

        var missing = geography.AtLevel(GeoLevels.Lau).Where(u => !byUat.ContainsKey(u.Id)).OrderBy(u => u.Id, StringComparer.Ordinal).ToList();
        if (missing.Count > 0)
        {
            issues.Info("source.none_recorded", $"{reduction.Table} ({year}): {missing.Count} UATs have no row and get 0: {string.Join(", ", missing.Select(u => $"{u.Name} ({u.Id})"))}.", context0);
        }

        foreach (var uat in missing)
        {
            byUat[uat.Id] = new double[parts];
        }

        var observations = new List<Observation>();
        void Add(string geoId, double[] values)
        {
            for (var i = 0; i < parts; i++)
            {
                observations.Add(new Observation(indicators[i].Id, geoId, year, Math.Round(values[i], 2)));
            }
        }

        var countries = new double[parts];
        foreach (var county in geography.AtLevel(GeoLevels.Nuts3).OrderBy(c => c.Id, StringComparer.Ordinal))
        {
            var sums = new double[parts];
            foreach (var uat in geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId == county.Id))
            {
                var values = byUat[uat.Id];
                for (var i = 0; i < parts; i++)
                {
                    sums[i] += values[i];
                }
            }

            Add(county.Id, sums);
            for (var i = 0; i < parts; i++)
            {
                countries[i] += sums[i];
            }
        }

        foreach (var (id, values) in byUat.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(id, values);
        }

        Add(geography.CountryCode, countries);
        return observations;
    }

    /// <summary>The part index of a use code: 1 TA, 2 PP, 3 CP, 4 any other.</summary>
    public static int PartOf(string use) => use switch
    {
        "TA" => 1,
        "PP" => 2,
        "CP" => 3,
        _ => 4,
    };
}

/// <summary>APIA's reference parcels (physical blocks) per UAT, area by main land use, 2025 and 2026.</summary>
public sealed class ApiaReferenceBlocksBuilder(IComputeCache? cache = null) : ApiaLandBuilder(cache)
{
    public static readonly IReadOnlyList<IndicatorDefinition> All = Define(
        "apia_blocks", "APIA reference parcels (physical blocks)", "APIA physical blocks");

    public override string DatasetId => "ro-apia-reference-blocks";

    protected override IReadOnlyList<IndicatorDefinition> Indicators => All;

    protected override IReadOnlyList<ApiaPackage> Packages { get; } =
    [
        new("2025", "parcele_de_referinta_blocuri_fizice_apia_2025"),
        new("2026", "parcele_de_referinta_blocuri_fizice_apia_2026"),
    ];

    protected override ApiaLayout Layout { get; } = new("siruta", "fol_pr_trn", "a0_aria");

    protected override string Title => "Agricultural land in APIA's reference parcels, per municipality";

    protected override string Description =>
        "Area of the physical blocks of APIA's land parcel identification system (LPIS, reference parcels) per municipality (UAT), by main land use (arable land, permanent grassland, permanent crops), with county and national sums, from APIA's yearly layers on data.gov.ro.";

    protected override IReadOnlyList<string> Tags => ["agriculture", "land use", "farmland", "APIA", "LPIS", "uat"];

    protected override IReadOnlyList<string> Notes =>
    [
        "A physical block is APIA's reference parcel: a stable piece of agricultural land with clear borders on which farmers declare their parcels; its area is the area APIA determined for it (field a0_aria, hectares). The area of the blocks is the agricultural land APIA has mapped, not all farmland and not the area farmed in a year.",
        "Each block's main land use (field fol_pr_trn) is used: TA arable land, PP permanent grassland, CP permanent crops, as APIA's layer description names them. A secondary use given for some blocks is not used. The layer also has the code PA, which APIA does not describe: it is counted under other use codes.",
        "Each block carries the SIRUTA code of its municipality; a code of a village would be counted to its municipality. Codes that match no municipality of today's register are not shown; the build report lists them with their area. A municipality with no block gets 0.",
        "The period is the year of APIA's layer (2025, 2026). County and national values are sums of the municipalities (computed by Locatrix). Only the attribute table of each layer is read; no polygons are published.",
        "Areas, neither better nor worse.",
    ];
}

/// <summary>Parcels declared by farmers to APIA (IPA layer, AGI Online) per UAT, area by land use, 2025.</summary>
public sealed class ApiaDeclaredParcelsBuilder(IComputeCache? cache = null) : ApiaLandBuilder(cache)
{
    public static readonly IReadOnlyList<IndicatorDefinition> All = Define(
        "apia_declared", "agricultural parcels declared by farmers to APIA", "Declared to APIA");

    public override string DatasetId => "ro-apia-declared-parcels";

    protected override IReadOnlyList<IndicatorDefinition> Indicators => All;

    protected override IReadOnlyList<ApiaPackage> Packages { get; } =
    [
        new("2025", "parcele_agricole_agionline_apia_2025"),
    ];

    protected override ApiaLayout Layout { get; } = new("sirsup_cod", "cat_use", "area");

    protected override string Title => "Agricultural parcels declared to APIA, per municipality";

    protected override string Description =>
        "Area of the agricultural parcels farmers declared to APIA in their single payment applications (IPA layer, AGI Online) per municipality (UAT), by land use (arable land, permanent grassland, permanent crops), with county and national sums, from APIA's layer on data.gov.ro.";

    protected override IReadOnlyList<string> Tags => ["agriculture", "land use", "farmland", "APIA", "LPIS", "uat"];

    protected override IReadOnlyList<string> Notes =>
    [
        "The parcels farmers declared to APIA in the year's single payment application, with the declared area (field area, hectares). Farmers must declare every agricultural parcel they use, even without asking for support, except parcels under 0.1 ha in some cases; land nobody declared is not counted.",
        "The land use is APIA's code (field cat_use): TA arable land, PP permanent grassland, CP permanent crops. The layer also has codes APIA does not describe (TAn, PPn, CPn, TAi, PPi, CPi, PA); they are counted under other use codes, and the build report lists each with its area.",
        "Each parcel carries the SIRUTA code of its municipality (field sirsup_cod); a code of a village would be counted to its municipality. Codes that match no municipality of today's register are not shown; the build report lists them with their area. A municipality with no declared parcel gets 0.",
        "The period is the year of the application (2025). County and national values are sums of the municipalities (computed by Locatrix). Only the attribute table is read; no parcel and no farmer is published.",
        "Areas, neither better nor worse.",
    ];
}
