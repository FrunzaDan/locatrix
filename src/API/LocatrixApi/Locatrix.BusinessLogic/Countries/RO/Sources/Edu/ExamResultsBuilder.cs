using System.Globalization;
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

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// Results of a national exam per municipality (UAT), county and country, from the Ministry of Education's yearly files
/// of pseudonymised candidate records on data.gov.ro (CC BY 4.0, and OGL-ROU-1.0 for 2014–2019 packages; the licence is
/// read per package). Each candidate is placed through the SIIIR code of their school → the school network of the
/// exam's school year → the SIRUTA locality → its UAT; a school in no UAT counts in the county its SIIIR code starts
/// with, when every network confirms that rule. Only aggregates are published; a value computed from fewer than
/// <see cref="MinCandidates"/> candidates is withheld and counted in the build report (ADR-0020). County and national
/// values count every candidate, those of withheld UATs included. Each file is reduced once to counts per school, kept in
/// the disk cache (<see cref="ExamReduction"/>).
/// </summary>
public sealed partial class ExamResultsBuilder(IRawStore raw, ExamSpec spec, IComputeCache? cache = null) : IDatasetBuilder, IRomaniaSpecific
{
    /// <summary>The smallest group of candidates a published value may come from (owner decision 2026-12-03, ADR-0020).</summary>
    public const int MinCandidates = 10;

    private const string Organization = "ministerul-educatiei";
    private const string DataGovRo = "https://data.gov.ro/";

    /// <summary>The licences read, CC BY 4.0 first: when two packages give the same year, the CC BY one is read.</summary>
    private static readonly string[] Licences = [SourceRegistry.CkanCcBy40, SourceRegistry.CkanOglRou10];

    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var reduction = new ExamReduction(cache, context.Issues);
        var (schools, networkLicences) = await LoadSchoolNetworksAsync(ckan, reduction, context, ct);
        var prefix = schools.CheckCountyPrefix(context.Geography);
        if (prefix.Holds)
        {
            context.Issues.Info("exam.county_prefix", string.Create(CultureInfo.InvariantCulture,
                $"The first two digits of the SIIIR code equal the SIRUTA county code for all {prefix.Checked} schools of the {schools.SchoolYears.Count} school networks (rule observed, not documented by the Ministry); schools in no UAT are counted in that county."));
        }
        else
        {
            context.Issues.Warning(IssueCodes.SourceSchemaChanged, string.Create(CultureInfo.InvariantCulture,
                $"The SIIIR code's first two digits differ from the school's SIRUTA county for {prefix.Mismatches} of {prefix.Checked} schools (e.g. {string.Join("; ", prefix.Examples)}); schools in no UAT are not placed in a county."));
        }

        var packages = await SearchAsync(ckan, ct);
        var observations = new List<Observation>();
        var indicators = new List<IndicatorDefinition>();
        var urls = new List<string>();
        var notes = new List<string>();
        var licences = new HashSet<string>(networkLicences, StringComparer.Ordinal);
        var retrievedAt = DateTimeOffset.MinValue;
        string? sourceUpdatedAt = null;
        var filesRead = new Dictionary<(string Part, int Year), RawFile>();
        foreach (var part in spec.Parts)
        {
            var editions = Discover(part, packages, context.Issues);
            if (editions.Count == 0)
            {
                if (part.Required)
                {
                    throw new InvalidDataException($"{part.Name}: no package under {string.Join(" or ", Licences)} found on data.gov.ro for {Organization}.");
                }

                context.Issues.Info("source.year_skipped", $"{part.Name}: no package found on data.gov.ro; not published.");
                continue;
            }

            var latest = editions.Keys.Max();
            var years = new List<string>();
            foreach (var (year, candidates) in editions.OrderByDescending(e => e.Key))
            {
                var label = $"{part.Name} {year}";
                var schoolYear = SchoolDirectory.SchoolYearOfExam(year);
                ExamFile? exam = null;
                Edition? edition = null;
                foreach (var (index, candidate) in candidates.Index())
                {
                    var file = await context.Raw.GetAsync("data-gov-ro", candidate.Resource.Url, ct);
                    var area = ExamReduction.Area(DatasetId, part.Name, year.ToString(CultureInfo.InvariantCulture))
                        + (index == 0 ? "" : $"-{index + 1}");
                    exam = reduction.Exam(area, file, part, label);
                    var linkedLayout = false;
                    if (exam is null && part.LinkedPart is { } linkedPart)
                    {
                        (exam, linkedLayout) = ParseThroughLinkedPart(reduction, $"{area}-linked", file, filesRead.GetValueOrDefault((linkedPart, year)), linkedPart, label, context.Issues, notes);
                    }

                    if (exam is not null)
                    {
                        edition = candidate;
                        filesRead[(part.Name, year)] = file;
                        retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
                        break;
                    }

                    if (linkedLayout)
                    {
                        continue;
                    }

                    context.Issues.Info("source.year_skipped",
                        $"{label}: {candidate.Resource.Url} has another layout (none of: {Describe(part.Layouts)}); not read.", candidate.Package.Name);
                }

                if (exam is null || edition is null)
                {
                    if (part.Required && year == latest)
                    {
                        throw new InvalidDataException($"{label}: the file layout changed (none of: {Describe(part.Layouts)}).");
                    }

                    continue;
                }

                foreach (var other in candidates.Where(c => c != edition))
                {
                    context.Issues.Info("source.year_skipped", $"{label}: also published as {other.Package.Name}; {edition.Package.Name} is read.");
                }

                context.RowsRead += exam.Rows;
                var network = schools.Has(schoolYear) ? schoolYear : schools.Nearest(schoolYear) ?? schoolYear;
                if (network != schoolYear)
                {
                    context.Issues.Info("exam.school_network_fallback",
                        $"{label}: no school network of {schoolYear} with SIRUTA codes; schools are placed with the {network} one (then the nearest others).");
                }

                var placed = ExamAggregation.Aggregate(exam, schools, schoolYear, context.Geography, prefix.Holds);
                var placement = Report(placed, exam, label, schoolYear, context.Issues);
                var published = part.Indicators.Where(i => !exam.Lacks.Contains(i.Definition.Id)).ToList();
                observations.AddRange(Observations(published, placed.ByGeo, Periods.Annual(year), context.Geography, context.Issues, label, placed.CountyOnlyByCounty));
                urls.Add(edition.Resource.Url);
                licences.Add(edition.Licence);
                if (string.CompareOrdinal(edition.Package.MetadataModified, sourceUpdatedAt) > 0)
                {
                    sourceUpdatedAt = edition.Package.MetadataModified;
                }

                var lacks = exam.Lacks.Count > 0 ? $"; no {string.Join(", ", exam.Lacks)} (missing from the file)" : "";
                var networkUsed = exam.BySchool.Count == 0 ? "no school codes, the file names the counties" : $"network {network}";
                years.Add(string.Create(CultureInfo.InvariantCulture,
                    $"{year} ({LicenceName(edition.Licence)}; {networkUsed}; {placement}{lacks})"));
            }

            if (years.Count == 0)
            {
                if (part.Required)
                {
                    throw new InvalidDataException($"{part.Name}: no year could be read.");
                }

                continue;
            }

            indicators.AddRange(part.Indicators.Select(i => i.Definition));
            years.Reverse();
            notes.Add($"{part.Name}, years read (licence; school network used; share of candidates placed in a UAT / only in a county): {string.Join(", ", years)}.");
        }

        reduction.ReportCache();
        if (indicators.Count == 0)
        {
            throw new InvalidDataException($"{spec.Exam}: no year could be read.");
        }

        List<string> sources = [];
        if (licences.Contains(SourceRegistry.CkanCcBy40))
        {
            sources.AddRange([SourceRegistry.ExamResults.Id, SourceRegistry.SchoolNetwork.Id]);
        }

        if (licences.Contains(SourceRegistry.CkanOglRou10))
        {
            sources.Add(SourceRegistry.ExamResultsOgl.Id);
        }

        sources.Add(SirutaRegister.Source.Id);
        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, Categories.Education, spec.Tags, sources,
            TemporalResolution.Annual, "Yearly (results published in the autumn after the exam)",
            indicators, urls, retrievedAt, sourceUpdatedAt,
            [
                .. notes,
                "Licences differ by package on data.gov.ro and are read per package: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) or OGL-ROU-1.0 (https://data.gov.ro/pages/licence; \"Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0\"). Commercial use is allowed under both.",
                .. spec.Notes,
                "Candidates are placed by the SIIIR code of their school (the school they are enrolled at, not the exam centre) → the Ministry's school network of the exam's school year (another year's network for schools missing from it, reported) → the SIRUTA code of the school's locality → its UAT. Networks: 2020–2026 workbooks (CC BY 4.0) and the 2013–2020 exports with SIRUTA codes (OGL-ROU-1.0; for 2015–2018 the \"specializări\" export, as the unit export gives locality names only).",
                prefix.Holds
                    ? string.Create(CultureInfo.InvariantCulture,
                        $"County of a school in no UAT (closed schools, units missing from the network): the first two digits of a SIIIR code are the SIRUTA county code (01 Alba … 40 Bucharest, 51 Călărași, 52 Giurgiu). This rule is observed, not documented by the Ministry: in this update it held for all {prefix.Checked:N0} school entries with a SIRUTA code of the {schools.SchoolYears.Count} network years {schools.SchoolYears.Min()} to {schools.SchoolYears.Max()} (0 exceptions; checked on every update). Such candidates count in their county and the country, not in a UAT.")
                    : $"The SIIIR prefix → county rule was contradicted by {prefix.Mismatches} schools in this build, so schools in no UAT count in the national values only.",
                $"Privacy: the files are pseudonymised records per candidate; only totals are published. A value computed from fewer than {MinCandidates} candidates is withheld, and where a county has a single withheld UAT a second UAT is withheld too, so that the first cannot be derived from the county value by subtraction. A small UAT may therefore have no value. County and national values count every candidate, those of withheld UATs included; the national value also counts candidates whose school could not be placed. UAT values therefore do not add up to the county value.",
                "Rates and means of counties and the country are computed from the candidate counts, never averaged from UAT values.",
                SmallGroups.Note,
            ],
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [SmallGroups.Flag] = SmallGroups.Label },
            SmallGroupFlags: [SmallGroups.Flag]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The published values for one year (ADR-0020). A value whose base group (<see cref="ExamIndicator.Base"/>) has fewer
    /// than <see cref="MinCandidates"/> candidates is withheld, at every level. County values count every candidate, so a
    /// county with a single withheld UAT would give its counts away by subtraction: there the published UAT with the
    /// smallest base group in that county is withheld too, for every indicator with the same base, and for an enrolled
    /// base also for those on the present base, from which its present count would follow (secondary suppression).
    /// Candidates counted in a county but in no UAT (<paramref name="countyOnly"/>, per county) are such a hidden group
    /// too when they are 1–9. Withheld values are counted per level and reported (info, <see cref="IssueCodes.PrivacyWithheld"/>).
    /// Groups with no candidate have no value.
    /// </summary>
    public static List<Observation> Observations(
        IReadOnlyList<ExamIndicator> indicators, IReadOnlyDictionary<string, ExamTally> byGeo, string period,
        GeographyReference geography, IssueLog issues, string label, IReadOnlyDictionary<string, ExamTally>? countyOnly = null)
    {
        var entities = byGeo.Keys.ToDictionary(g => g, g => geography.Matcher.ById(g), StringComparer.Ordinal);
        string LevelOf(string geo) => entities[geo]?.Level ?? GeoLevels.Country;

        // Primary: base group of 1–9 candidates. Secondary: a second UAT where a county has only one primary.
        var primary = new HashSet<(string Geo, ExamBase Base)>();
        foreach (var (geo, tally) in byGeo)
        {
            foreach (var b in indicators.Select(i => i.Base).Distinct())
            {
                if (Count(tally, b) is > 0 and < MinCandidates)
                {
                    primary.Add((geo, b));
                }
            }
        }

        // Hidden groups per county and base: withheld UATs, and the county's candidates in no UAT when they are 1–9.
        var hidden = new Dictionary<(string County, ExamBase Base), int>();
        foreach (var (geo, b) in primary.Where(p => LevelOf(p.Geo) == GeoLevels.Lau && entities[p.Geo]?.ParentId is not null))
        {
            var key = (entities[geo]!.ParentId!, b);
            hidden[key] = hidden.GetValueOrDefault(key) + 1;
        }

        foreach (var (county, tally) in countyOnly ?? new Dictionary<string, ExamTally>())
        {
            foreach (var b in indicators.Select(i => i.Base).Distinct().Where(b => Count(tally, b) is > 0 and < MinCandidates))
            {
                hidden[(county, b)] = hidden.GetValueOrDefault((county, b)) + 1;
            }
        }

        var secondary = new HashSet<(string Geo, ExamBase Base)>();
        foreach (var ((county, b), _) in hidden.Where(h => h.Value == 1).OrderBy(h => h.Key.County, StringComparer.Ordinal))
        {
            var partner = byGeo
                .Where(g => entities[g.Key]?.ParentId == county && LevelOf(g.Key) == GeoLevels.Lau
                    && Count(g.Value, b) >= MinCandidates)
                .OrderBy(g => Count(g.Value, b)).ThenBy(g => g.Key, StringComparer.Ordinal)
                .Select(g => g.Key)
                .FirstOrDefault();
            if (partner is not null)
            {
                secondary.Add((partner, b));
                if (b == ExamBase.Enrolled)
                {
                    // Its present count would still follow from its pass count and pass rate (present = passed / rate).
                    secondary.Add((partner, ExamBase.Present));
                }
            }
        }

        var observations = new List<Observation>();
        var withheld = new List<(string Level, string Indicator, bool Secondary)>();
        foreach (var (geo, tally) in byGeo.OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            foreach (var indicator in indicators)
            {
                if (indicator.BaseCount(tally) == 0)
                {
                    continue;
                }

                if (primary.Contains((geo, indicator.Base)) || secondary.Contains((geo, indicator.Base)))
                {
                    withheld.Add((LevelOf(geo), indicator.Definition.Id, secondary.Contains((geo, indicator.Base))));
                    continue;
                }

                observations.Add(new Observation(indicator.Definition.Id, geo, period, Math.Round(indicator.Value(tally), 4, MidpointRounding.AwayFromZero),
                    // A rate or mean of few candidates is published but not ranked (ADR-0103); a count is what it is.
                    indicator.Definition.Aggregation == Aggregation.None ? SmallGroups.FlagOf(indicator.BaseCount(tally)) : null));
            }
        }

        foreach (var level in withheld.Select(w => w.Level).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal))
        {
            var counts = indicators
                .Select(i => (i.Definition.Id, All: withheld.Count(w => w.Level == level && w.Indicator == i.Definition.Id),
                    Secondary: withheld.Count(w => w.Level == level && w.Indicator == i.Definition.Id && w.Secondary)))
                .Where(c => c.All > 0)
                .Select(c => $"{c.Id} {c.All} ({c.Secondary} secondary)");
            var units = byGeo.Keys.Count(g => LevelOf(g) == level);
            issues.Info(IssueCodes.PrivacyWithheld,
                $"{label}: values from fewer than {MinCandidates} candidates withheld ({level}, {units} units with candidates; secondary = withheld so that a county's only withheld unit cannot be derived by subtraction): {string.Join(", ", counts)}.");
        }

        return observations;

        static int Count(ExamTally tally, ExamBase b) => b == ExamBase.Enrolled ? tally.Enrolled : tally.Present;
    }

    /// <summary>
    /// A file whose schools are internal numbers (<see cref="ExamFileParser.BaccalaureateInternalSchoolLayout"/>), read
    /// through <paramref name="linked"/>, the file of <paramref name="linkedPart"/> for the same year: published only
    /// when every number maps one-to-one to a SIIIR code (<see cref="ExamSchoolCodeMap"/>). The outcome is reported either
    /// way (info <c>exam.school_code_map</c>), and a year left out is also stated in the dataset notes. Returns whether
    /// the file has that layout.
    /// </summary>
    private static (ExamFile? Exam, bool InternalNumbers) ParseThroughLinkedPart(
        ExamReduction reduction, string area, RawFile file, RawFile? linked, string linkedPart, string label, IssueLog issues, List<string> notes)
    {
        var stored = reduction.LinkedExam(area, file, linked, label);
        if (stored.Map is not { } map)
        {
            return (null, false);
        }

        var how = $"its file gives each school as the exam application's internal number (SCOALA), not the SIIIR code; the numbers were linked to SIIIR codes through the candidate codes it shares with the {linkedPart} file of the same year{(linked is null ? " (not read: none could be read)" : "")}";
        if (!map.IsOneToOne)
        {
            issues.Info("exam.school_code_map", $"{label}: not published: {how}, and the link is not one-to-one: {map.Describe()}.");
            notes.Add($"{label} is not published: {how}, and not every number maps to exactly one SIIIR code ({map.Describe(examples: 0)}; details in the update report).");
            return (null, true);
        }

        issues.Info("exam.school_code_map", $"{label}: {how}; every number maps one-to-one: {map.Describe()}.");
        issues.Replay(stored.Issues);
        return (stored.Exam, true);
    }

    private static string LicenceName(string ckanLicence) => ckanLicence == SourceRegistry.CkanOglRou10 ? "OGL-ROU-1.0" : "CC BY 4.0";

    private static string Describe(IReadOnlyList<ExamLayout> layouts) =>
        string.Join("; ", layouts.Select(l => $"{l.Name}: {string.Join(", ", l.Columns)}"));

    /// <summary>Reports the schools placed in a county only (info) or nowhere (warning); returns the placement shares for the notes.</summary>
    private static string Report(ExamGeography placed, ExamFile exam, string label, string schoolYear, IssueLog issues)
    {
        static string List(IReadOnlyDictionary<string, int> schools) => string.Join(", ",
            schools.OrderByDescending(s => s.Value).ThenBy(s => s.Key, StringComparer.Ordinal).Select(s => $"{s.Key} ({s.Value})"));

        if (placed.CountyOnlySchools.Count > 0)
        {
            issues.Info("exam.county_only",
                $"{label}: {placed.CountyOnlySchools.Count} schools are in no school network (or their locality in no UAT); their {placed.CountyOnlySchools.Values.Sum()} candidates count in the county of their SIIIR code and in the national values, not in a UAT. SIIIR code (candidates): {List(placed.CountyOnlySchools)}.");
        }

        if (placed.UnmatchedSchools.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched,
                $"{label}: {placed.UnmatchedSchools.Count} schools could not be placed in a UAT or a county; their {placed.CandidatesUnmatched} candidates count in the national values only. School (candidates): {List(placed.UnmatchedSchools)}.");
        }

        foreach (var (year, n) in placed.CandidatesByFallbackYear.OrderBy(y => y.Key, StringComparer.Ordinal))
        {
            issues.Info("exam.school_network_fallback",
                $"{label}: {n} candidates' schools are missing from the {schoolYear} school network and were placed with the {year} one.");
        }

        var enrolled = Math.Max(1, exam.Total.Enrolled);
        var inUat = 100.0 * (exam.Total.Enrolled - placed.CandidatesUnmatched - placed.CandidatesCountyOnly) / enrolled;
        var inCounty = 100.0 * placed.CandidatesCountyOnly / enrolled;
        issues.Info("exam.summary", string.Create(CultureInfo.InvariantCulture,
            $"{label}: {exam.Total.Enrolled} candidates {(exam.Lacks.Any(l => l.EndsWith("_enrolled", StringComparison.Ordinal)) ? "listed (enrolment not in the file)" : "enrolled")}, {exam.Total.Present} present, {exam.Total.Passed} passed; {exam.BySchool.Count} schools; {inUat:0.00} % of candidates placed in a UAT, {inCounty:0.00} % in a county only."));
        return string.Create(CultureInfo.InvariantCulture, $"{inUat:0.00} % / {inCounty:0.00} %");
    }

    /// <summary>
    /// Every school network package of the Ministry under CC BY 4.0 or OGL-ROU-1.0, merged per school year (the unit
    /// export first, then the "specializări" one): SIIIR code → SIRUTA code. Files that give locality names only are
    /// reported and not used. Returns the licences of the networks used.
    /// </summary>
    private static async Task<(SchoolDirectory Schools, IReadOnlyCollection<string> Licences)> LoadSchoolNetworksAsync(
        CkanClient ckan, ExamReduction reduction, BuildContext context, CancellationToken ct)
    {
        var packages = await ckan.PackageSearchAsync("retea scolara", $"organization:{Organization}", rows: 50, ct);
        var byYear = new Dictionary<string, Dictionary<string, string>>(StringComparer.Ordinal);
        var licences = new HashSet<string>(StringComparer.Ordinal);
        var namesOnly = new List<string>();
        foreach (var package in packages
                     .Where(p => Licences.Contains(p.LicenseId))
                     .OrderBy(p => p.Name.Contains("specializari", StringComparison.Ordinal))
                     .ThenBy(p => Array.IndexOf(Licences, p.LicenseId))
                     .ThenBy(p => p.Name, StringComparer.Ordinal))
        {
            var year = SchoolYear.Of(package.Title) ?? SchoolYear.Of(package.Name);
            var resource = ExamTables.Extensions[..2]
                .Select(ext => package.Resources.FirstOrDefault(r =>
                    r.Url.StartsWith(DataGovRo, StringComparison.OrdinalIgnoreCase) && r.Url.EndsWith(ext, StringComparison.OrdinalIgnoreCase)))
                .FirstOrDefault(r => r is not null);
            if (year is null || resource is null)
            {
                continue;
            }

            var file = await context.Raw.GetAsync("data-gov-ro", resource.Url, ct);
            var codes = reduction.SchoolCodes(package.Name, file, year);
            if (codes.Count == 0)
            {
                namesOnly.Add($"{package.Name} ({year})");
                continue;
            }

            var merged = byYear.TryGetValue(year, out var existing) ? existing : byYear[year] = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var (code, siruta) in codes)
            {
                merged.TryAdd(code, siruta);
            }

            licences.Add(package.LicenseId!);
        }

        if (namesOnly.Count > 0)
        {
            context.Issues.Info("exam.school_networks",
                $"School network files without SIIIR/SIRUTA code columns (locality names only), not used: {string.Join(", ", namesOnly)}.");
        }

        context.Issues.Info("exam.school_networks",
            $"School networks used to place schools: {string.Join(", ", byYear.Select(y => $"{y.Key} ({y.Value.Count} units)").Order(StringComparer.Ordinal))}.");
        return (new SchoolDirectory(byYear.ToDictionary(y => y.Key, y => (IReadOnlyDictionary<string, string>)y.Value, StringComparer.Ordinal)), licences);
    }
}
