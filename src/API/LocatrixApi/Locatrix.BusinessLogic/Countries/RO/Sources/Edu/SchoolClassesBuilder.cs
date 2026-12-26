using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// School classes, kindergarten groups and their pupils per UAT and school year, from the Ministry of Education's class lists
/// on data.gov.ro (one package per school year since 2015-2016, CC BY 4.0). A class of several grades taught together is
/// split over its rows as fractions, so fractions are added (<see cref="SchoolClassFiles"/>). Files up to 2024-2025 name the
/// municipality; from 2025-2026 the unit's SIIIR code is looked up in the school network, then its locality's name.
/// </summary>
public sealed class SchoolClassesBuilder(IRawStore raw, IComputeCache? cache = null) : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    /// <summary>The first school year whose file puts the classes taught together under "Simultan" (0 classes there before).</summary>
    public const string FirstSimultaneousYear = "2017-2018";

    /// <summary>The first school year whose file counts "distinct pupils" per class: 3 % more pupils than INS; within 1 % before, but for 3 % fewer in 2015-2016 and 2017-2018.</summary>
    public const string PupilBreakYear = "2025-2026";

    public const string PupilBreakFlag = "new_pupil_count";

    private static readonly string CodeHash = StepCode.Hash(
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/Edu/SchoolClassFiles.cs",
        "Locatrix.BusinessLogic/Core/Formats/XlsxReader.cs",
        "Locatrix.BusinessLogic/Core/Text/",
    ]);

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    /// <summary>The published levels: the file's levels, the id's ending and the words of names and descriptions.</summary>
    private static readonly (string[] Levels, string Id, string Name, string Words)[] SchoolLevels =
    [
        ([SchoolClassFiles.Primary], "primary", "primary school", "in primary school (preparatory grade to 4th grade)"),
        ([SchoolClassFiles.LowerSecondary], "lower_secondary", "lower secondary school", "in lower secondary school (5th to 8th grade)"),
        ([SchoolClassFiles.HighSchool, SchoolClassFiles.Vocational], "upper_secondary", "high school and vocational school", "in high school and vocational school (from the 9th grade)"),
        ([SchoolClassFiles.PostSecondary], "post_secondary", "post-secondary school", "in post-secondary schools (after high school, not university)"),
    ];

    /// <summary>What Clar divides, from the unrounded sums: the indicator, its counts, its classes and the factor.</summary>
    private static readonly (IndicatorDefinition Indicator, string Of, string[] By, double Scale)[] Shares =
    [
        .. SchoolLevels.Take(3).Select(l => (PerClass($"pupils_per_class_{l.Id}", $"Pupils per class in {l.Name}",
            $"How many pupils a class {l.Words} has on average. Special schools and evening classes are counted too. A class of several grades taught together is one class.",
            "pupils per class", $"pupils in {l.Name} ÷ classes in {l.Name}"), $"pupils_{l.Id}", new[] { $"classes_{l.Id}" }, 1.0)),
        (PerClass("children_per_kindergarten_group", "Children per kindergarten group", "How many children a kindergarten group has on average.",
            "children per group", "children in kindergarten groups ÷ kindergarten groups"), "kindergarten_children", ["kindergarten_groups"], 1),
        (PerClass("classes_grades_together_share", "Share of classes with several grades taught together",
            "Of every 100 classes in primary and lower secondary school, how many have pupils of several grades with one teacher at the same time (\"predare simultană\").",
            "%", "classes with several grades taught together ÷ classes in primary and lower secondary school × 100"), "classes_grades_together", ["classes_primary", "classes_lower_secondary"], 100),
    ];

    public static readonly IReadOnlyList<IndicatorDefinition> Indicators =
    [
        new("classes", "School classes",
            "School classes from the preparatory grade to post-secondary school, state and private, by where the school is. Kindergarten groups are counted apart. A class of several grades taught together counts once.",
            "classes", Aggregation.Sum, 1, CountyAndCountry),
        .. SchoolLevels.Select(l => new IndicatorDefinition($"classes_{l.Id}", $"Classes in {l.Name}",
            $"Classes {l.Words}. When grades of two levels learn in one class, each level has its part of that class, so the number can have a decimal.",
            "classes", Aggregation.Sum, 1, CountyAndCountry) with
        { PartOf = "classes" }),
        new("classes_grades_together", "Classes with several grades taught together",
            "Classes in primary and lower secondary school where one teacher teaches pupils of several grades at the same time (\"predare simultană\"). It happens where a school has few children of each age.",
            "classes", Aggregation.Sum, 1, CountyAndCountry),
        new("kindergarten_groups", "Kindergarten groups",
            "Groups of children in kindergartens, state and private, by where the kindergarten is. A group with children of several ages counts once.",
            "groups", Aggregation.Sum, 1, CountyAndCountry),
        new("pupils_in_classes", "Pupils in school classes",
            "Pupils in school classes from the preparatory grade to post-secondary school, by where the school is, not by where the pupils live.",
            "persons", Aggregation.Sum, 0, CountyAndCountry),
        .. SchoolLevels.Select(l => new IndicatorDefinition($"pupils_{l.Id}", $"Pupils in {l.Name}",
            $"Pupils {l.Words}, by where the school is, not by where the pupils live.",
            "persons", Aggregation.Sum, 0, CountyAndCountry) with
        { PartOf = "pupils_in_classes" }),
        new("pupils_grades_together", "Pupils in classes with several grades taught together",
            "Pupils of primary and lower secondary school who learn in one class with pupils of other grades, with one teacher (\"predare simultană\").",
            "persons", Aggregation.Sum, 0, CountyAndCountry),
        new("kindergarten_children", "Children in kindergarten groups",
            "Children in kindergarten groups, by where the kindergarten is, not by where the children live.",
            "persons", Aggregation.Sum, 0, CountyAndCountry),
        .. Shares.Select(s => s.Indicator),
    ];

    private static IndicatorDefinition PerClass(string id, string name, string description, string unit, string formula) =>
        new(id, name, description, unit, Aggregation.None, 1, [], formula);

    public string DatasetId => "ro-school-classes-uat";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    /// <summary>Every place adds up to the country but for rows without a place, which are reported; an average over 36 pupils points to a source error.</summary>
    public DatasetChecks Checks => new(DatasetId,
        [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. Indicators.Where(i => i.Aggregation == Aggregation.Sum).Select(i => i.Id)], 3, IssueSeverity.Warning)],
        [
            new RangeCheck([.. IndicatorIds], 0, null, null, IssueSeverity.Error),
            new RangeCheck([.. Shares.Where(s => s.Scale == 1).Select(s => s.Indicator.Id)], 1, 36, null, IssueSeverity.Warning, NamePlaces: 8),
        ],
        [new CoverageCheck(GeoLevels.Nuts3, 42, [.. IndicatorIds], null, IssueSeverity.Warning)],
        [new RepeatedPeriodCheck(GeoLevels.Nuts3, ["pupils_in_classes"], 5, IssueSeverity.Warning)],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal),
        [new StepCheck(GeoLevels.Nuts3, 1.25, ["classes", "pupils_in_classes"], null, IssueSeverity.Warning)]);

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var packages = Editions(await ckan.PackageSearchAsync("elevi inmatriculati", "organization:ministerul-educatiei", rows: 50, ct));
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrieved = DateTimeOffset.MinValue;
        string? updated = null;
        foreach (var (year, package, resource) in packages)
        {
            CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
            var file = await context.Raw.GetAsync(SourceRegistry.EduClasses.Id, resource.Url, ct);
            urls.Add(resource.Url);
            retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
            updated = string.CompareOrdinal(package.MetadataModified, updated) > 0 ? package.MetadataModified : updated;
            var read = ReducedCache.GetOrCompute(cache, $"{DatasetId}-{year}", ReducedCache.Key(CodeHash, [file.Sha256]),
                () => SchoolClassFiles.Read(XlsxReader.StreamRows(file.Path)), context.Issues);
            Report(read, year, context.Issues);
            var schools = read.Groups.Any(g => g.Unit is not null) ? await SchoolsAsync(context, ct) : null;
            observations.AddRange(Count(read, year, schools, localities, context));
        }

        var draft = new DatasetDraft(
            DatasetId,
            "School classes and their pupils per municipality (Ministry of Education)",
            "How many school classes and kindergarten groups each municipality, town and commune has, how many children are in them, and in how many classes several grades learn together, from the Ministry of Education's class lists, for every school year since 2015–2016.",
            Categories.Education, ["education", "schools", "classes", "pupils", "kindergartens", "uat"],
            [SourceRegistry.EduClasses.Id, SourceRegistry.SchoolNetwork.Id], TemporalResolution.Annual, "Yearly (per school year)",
            Indicators, urls, retrieved, updated is { Length: >= 10 } u ? u[..10] : null,
            [
                "Periods are school years (\"2025-2026\"). Each file shows one day of its school year: the file of 2025–2026 is from February, those of 2021–2022 to 2023–2024 are from June, after some classes had finished.",
                "The Ministry's lists have one row for each grade in a class. When several grades learn together, each grade's row has a part of the class (0.5 and 0.5), so Clar adds up the parts and never counts the rows.",
                "State and private schools are counted, with special schools, evening classes and the second-chance programme. Crèches, children's clubs and school sports clubs are not. The extra classes for arts and sports (\"suplimentar\") are left out, because their pupils are already counted in their own class.",
                "Classes are counted where the school is. Files up to 2024–2025 name the municipality. The file of 2025–2026 names only the school, so Clar finds its municipality in the Ministry's school network.",
                "A 0 means that the Ministry's list has no such class in the place in that year.",
                "Pupils from 2025–2026 are not comparable with earlier years: the Ministry counts them in another way (\"distinct pupils\"), and its total is about 3 % higher than that of the National Institute of Statistics (INS). Before that year the two differ by less than 1 %, except in 2015–2016 and 2017–2018, when the Ministry has 3 % fewer. The numbers of classes are not affected.",
                "Classes with several grades taught together are published from 2017–2018: the files of 2015–2016 and 2016–2017 do not mark them properly.",
                "The averages per class and the share of classes with several grades are computed by Clar from the same lists. A place without such a class has no average.",
                "Neither more nor fewer classes is better. Small classes and several grades in one class are common where few children live.",
            ],
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [PupilBreakFlag] = "the Ministry counts pupils in another way from this year" },
            SeriesBreakFlags: [PupilBreakFlag]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>One package per school year by its title ("Elevi înmatriculați anul școlar 2025-2026"), oldest first. Public for tests.</summary>
    public static List<(string Year, CkanPackage Package, CkanResource Resource)> Editions(IEnumerable<CkanPackage> packages)
    {
        ArgumentNullException.ThrowIfNull(packages);
        var editions = packages
            .Where(p => NameNormalizer.Key(p.Title).StartsWith("ELEVI INMATRICULATI", StringComparison.Ordinal))
            .Select(p => (Year: SchoolYear.Of(p.Title), Package: p,
                Resource: p.Resources.FirstOrDefault(r => r.Url.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))))
            .Where(p => p.Year is not null && p.Resource is not null)
            .GroupBy(p => p.Year!, StringComparer.Ordinal)
            .Select(g => (g.Key, g.First().Package, g.First().Resource!))
            .OrderBy(p => p.Key, StringComparer.Ordinal).ToList();
        return editions.Count > 0 ? editions : throw new InvalidDataException("data.gov.ro has no class list of the Ministry of Education.");
    }

    private static void Report(ClassFile file, string year, IssueLog issues)
    {
        issues.Info("source.class_rows", string.Create(CultureInfo.InvariantCulture,
            $"{year}: {file.Rows:N0} rows; {file.Repeated:N0} exact repeats of a school's row counted once; {file.SupplementaryClasses:N1} extra classes (\"Suplimentar\", {file.SupplementaryPupils:N0} pupils) left out."), year);
        if (file.Unreadable > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{year}: {file.Unreadable:N0} numbers of classes or pupils cannot be read; not counted.", year);
        }

        if (file is { TotalClasses: { } classes, TotalPupils: { } pupils } && (Math.Abs(classes - file.SumClasses) > 1 || Math.Abs(pupils - file.SumPupils) > 1))
        {
            issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture,
                $"{year}: the file's own total ({classes:N1} classes, {pupils:N0} pupils) is not the sum of its rows ({file.SumClasses:N1}, {file.SumPupils:N0}); the rows are published."), year);
        }
    }

    /// <summary>The newest school network: a unit's SIIIR code → the SIRUTA code of its locality.</summary>
    private async Task<IReadOnlyDictionary<string, string>> SchoolsAsync(BuildContext context, CancellationToken ct)
    {
        var (package, year, _, file) = await SchoolNetworkBuilder.LatestAsync(raw, context.Issues, ct);
        return new ExamReduction(cache, context.Issues).SchoolCodes(package.Name, file, year);
    }

    /// <summary>
    /// The indicators of one school year per UAT, county and country. A row whose place cannot be read counts for its county
    /// and the country; the other places of that county then get no 0, because the class may be theirs. Public for tests.
    /// </summary>
    public static List<Observation> Count(
        ClassFile file, string year, IReadOnlyDictionary<string, string>? schools, UatLocalities? localities, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(context);
        context.RowsRead += file.Rows;
        var sums = new Dictionary<(string Indicator, string Geo), double>();
        var incomplete = new HashSet<string>(StringComparer.Ordinal);
        var unplaced = new Dictionary<string, double>(StringComparer.Ordinal);
        var byName = new SortedSet<string>(StringComparer.Ordinal);
        var groups = file.Groups.Where(g => IdsOf(g, year).Count > 0).ToList();
        foreach (var group in groups)
        {
            if (!CnasContractedProvidersBuilder.Houses.TryGetValue(group.County, out var name)
                || CountySeries.MatchCounty(context, name, year) is not { } countyId)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"{year}: county code '{group.County}' matches no county; {group.Classes:N1} classes are left out.", year);
                continue;
            }

            var county = context.Geography.Matcher.ById(countyId)!;
            var uat = group.Unit is { } unit && schools?.GetValueOrDefault(unit) is { } siruta
                ? context.Geography.MunicipalityOf(siruta) : null;
            if (uat is null || uat.ParentId != countyId)
            {
                var match = UatNameMatcher.Resolve(context.Geography, county, group.Place, localities);
                uat = match.Uat;
                if (uat is not null && (group.Unit is not null || match.Kind is not (UatMatchKind.Exact or UatMatchKind.Sector or UatMatchKind.Prefix)))
                {
                    byName.Add($"{group.Place} ({group.County}) = {uat.Name}");
                }
            }

            if (uat is null)
            {
                incomplete.Add(countyId);
                var label = $"{group.Place} ({group.County})";
                unplaced[label] = unplaced.GetValueOrDefault(label) + group.Classes;
            }

            foreach (var (id, value) in IdsOf(group, year))
            {
                foreach (var geo in new[] { uat?.Id, countyId, context.Geography.CountryCode })
                {
                    if (geo is not null)
                    {
                        sums[(id, geo)] = sums.GetValueOrDefault((id, geo)) + value;
                    }
                }
            }
        }

        if (groups.Count == 0)
        {
            throw new InvalidDataException($"{year}: no school class read.");
        }

        if (byName.Count > 0)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"{year}: {byName.Count} place names read by another spelling or by the school's locality: {string.Join("; ", byName.Take(12))}.", year);
        }

        if (unplaced.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{year}: {unplaced.Values.Sum():N1} classes and groups in {unplaced.Count} place names that match no municipality count for their county and the country only: {string.Join("; ", unplaced.OrderByDescending(u => u.Value).Take(12).Select(u => $"{u.Key} {u.Value:N1}"))}."), year);
        }

        var result = new List<Observation>();
        var places = context.Geography.AtLevel(GeoLevels.Lau).Concat(context.Geography.AtLevel(GeoLevels.Nuts3)).Append(context.Geography.Matcher.ById(context.Geography.CountryCode)!);
        var published = Indicators.Where(i => !i.Id.Contains("_grades_together", StringComparison.Ordinal) || HasSimultaneous(year)).ToList();
        foreach (var place in places)
        {
            foreach (var indicator in published.Where(i => i.Aggregation == Aggregation.Sum))
            {
                if (!sums.TryGetValue((indicator.Id, place.Id), out var value) && incomplete.Contains(place.ParentId ?? ""))
                {
                    continue;
                }

                result.Add(Observed(indicator, value, place.Id));
            }

            // No class or no pupil on the list: no average. A share of 0 % is a value.
            foreach (var (indicator, of, by, scale) in Shares.Where(s => published.Contains(s.Indicator)))
            {
                var classes = by.Sum(id => sums.GetValueOrDefault((id, place.Id)));
                var counted = sums.GetValueOrDefault((of, place.Id));
                if (classes > 0 && (counted > 0 || scale > 1))
                {
                    result.Add(Observed(indicator, counted / classes * scale, place.Id));
                }
            }
        }

        return result;

        Observation Observed(IndicatorDefinition indicator, double value, string geo) => new(indicator.Id, geo, year,
            Math.Round(value, indicator.Decimals, MidpointRounding.AwayFromZero),
            year == PupilBreakYear && indicator.Unit is ("persons" or "pupils per class" or "children per group") ? PupilBreakFlag : null);
    }

    private static bool HasSimultaneous(string year) => string.CompareOrdinal(year, FirstSimultaneousYear) >= 0;

    /// <summary>The indicators a group counts for, with its classes or pupils; none for levels that are not published.</summary>
    private static List<(string Id, double Value)> IdsOf(ClassGroup group, string year)
    {
        if (group.Level == SchoolClassFiles.Kindergarten)
        {
            return [("kindergarten_groups", group.Classes), ("kindergarten_children", group.Pupils)];
        }

        var level = SchoolLevels.FirstOrDefault(l => l.Levels.Contains(group.Level));
        if (level.Id is null)
        {
            return [];
        }

        List<(string, double)> ids =
            [("classes", group.Classes), ($"classes_{level.Id}", group.Classes), ("pupils_in_classes", group.Pupils), ($"pupils_{level.Id}", group.Pupils)];
        if (group.Simultaneous && HasSimultaneous(year) && group.Level is (SchoolClassFiles.Primary or SchoolClassFiles.LowerSecondary))
        {
            ids.AddRange([("classes_grades_together", group.Classes), ("pupils_grades_together", group.Pupils)]);
        }

        return ids;
    }
}
