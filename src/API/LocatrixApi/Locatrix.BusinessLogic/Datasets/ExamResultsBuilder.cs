using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Abstractions;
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

/// <summary>The group of candidates a value is computed from: all enrolled, or those present.</summary>
public enum ExamBase
{
    Enrolled,
    Present,
}

/// <summary>An indicator of an exam dataset: its definition, the candidates it is computed over, and its value.</summary>
/// <param name="Base">The group of candidates the value is computed from; below <see cref="ExamResultsBuilder.MinCandidates"/> the value is withheld.</param>
public sealed record ExamIndicator(IndicatorDefinition Definition, ExamBase Base, Func<ExamTally, double> Value)
{
    public int BaseCount(ExamTally tally) => Base == ExamBase.Enrolled ? tally.Enrolled : tally.Present;
}

/// <summary>
/// One series of files of an exam: its packages (by title), its file layouts and its indicators. The Bacalaureat has
/// two, one per session; a candidate of both sessions counts in each, never twice in one indicator.
/// </summary>
/// <param name="Required">The build fails when the latest year of a required part cannot be read (a changed layout).</param>
/// <param name="LinkedPart">The part whose file of the same year links a file that names schools by an internal number
/// to SIIIR codes through the candidate codes (<see cref="ExamSchoolCodeMap"/>); read before this one.</param>
public sealed record ExamPart(
    string Name,
    Func<string, bool> IsPackageTitle,
    IReadOnlyList<ExamLayout> Layouts,
    Func<IEnumerable<string[]>, IssueLog, string, ExamFile?> Parse,
    IReadOnlyList<ExamIndicator> Indicators,
    bool Required,
    string? LinkedPart = null);

/// <summary>What differs between the exams: the packages, the file layouts and the indicators.</summary>
public sealed record ExamSpec(
    string DatasetId,
    string Exam,
    string Title,
    string Description,
    IReadOnlyList<string> Tags,
    IReadOnlyList<string> Queries,
    IReadOnlyList<ExamPart> Parts,
    IReadOnlyList<string> Notes)
{
    public IReadOnlyList<ExamIndicator> Indicators => Parts.SelectMany(p => p.Indicators).ToList();
}

/// <summary>
/// Results of a national exam per municipality (UAT), county and country, from the Ministry of Education's yearly files
/// of pseudonymised candidate records on data.gov.ro (CC BY 4.0, and OGL-ROU-1.0 for 2014–2019 packages; the licence is
/// read per package). Each candidate is placed through the SIIIR code of their school → the school network of the
/// exam's school year → the SIRUTA locality → its UAT; a school in no UAT counts in the county its SIIIR code starts
/// with, when every network confirms that rule. Only aggregates are published; a value computed from fewer than
/// <see cref="MinCandidates"/> candidates is withheld and counted in the build report (ADR-0020). County and national
/// values count every candidate, those of withheld UATs included.
/// </summary>
public sealed partial class ExamResultsBuilder(IRawStore raw, ExamSpec spec) : IDatasetBuilder
{
    /// <summary>The smallest group of candidates a published value may come from (owner decision 2026-12-03, ADR-0020).</summary>
    public const int MinCandidates = 10;

    private const string Organization = "ministerul-educatiei";
    private const string DataGovRo = "https://data.gov.ro/";

    /// <summary>The licences read, CC BY 4.0 first: when two packages give the same year, the CC BY one is read.</summary>
    private static readonly string[] Licences = [SourceRegistry.CkanCcBy40, SourceRegistry.CkanOglRou10];

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var (schools, networkLicences) = await LoadSchoolNetworksAsync(ckan, context, ct);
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
        var filesRead = new Dictionary<(string Part, int Year), string>();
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
                foreach (var candidate in candidates)
                {
                    var file = await context.Raw.GetAsync("data-gov-ro", candidate.Resource.Url, ct);
                    exam = ExamTables.Read(file.Path).Select(rows => part.Parse(rows, context.Issues, label)).FirstOrDefault(e => e is not null);
                    var linkedLayout = false;
                    if (exam is null && part.LinkedPart is { } linkedPart)
                    {
                        (exam, linkedLayout) = ParseThroughLinkedPart(file.Path, filesRead.GetValueOrDefault((linkedPart, year)), linkedPart, label, context.Issues, notes);
                    }

                    if (exam is not null)
                    {
                        edition = candidate;
                        filesRead[(part.Name, year)] = file.Path;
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

                var lacks = exam.Lacks.Count > 0 ? $"; no {string.Join(", ", exam.Lacks)} (not in the file)" : "";
                var networkUsed = exam.BySchool.Count == 0 ? "no school codes, counties named in the file" : $"network {network}";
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

        sources.Add(SourceRegistry.InsSiruta.Id);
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
                        $"County of a school in no UAT (closed schools, units missing from the network): the first two digits of a SIIIR code are the SIRUTA county code (01 Alba … 40 Bucharest, 51 Călărași, 52 Giurgiu). This rule is observed, not documented by the Ministry: in this build it held for all {prefix.Checked:N0} school entries with a SIRUTA code of the {schools.SchoolYears.Count} network years {schools.SchoolYears.Min()} to {schools.SchoolYears.Max()} (0 exceptions; checked on every build). Such candidates count in their county and the country, not in a UAT.")
                    : $"The SIIIR prefix → county rule was contradicted by {prefix.Mismatches} schools in this build, so schools in no UAT count in the national values only.",
                $"Privacy (ADR-0020): the files are pseudonymised records per candidate; only totals are published. A value computed from fewer than {MinCandidates} candidates is withheld, and where a county has a single withheld UAT a second UAT is withheld too, so that the first cannot be derived from the county value by subtraction. A small UAT may therefore have no value. County and national values count every candidate, those of withheld UATs included; the national value also counts candidates whose school could not be placed. UAT values therefore do not add up to the county value.",
                "Rates and means of counties and the country are computed from the candidate counts, never averaged from UAT values.",
            ]);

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

                observations.Add(new Observation(indicator.Definition.Id, geo, period, Math.Round(indicator.Value(tally), 4, MidpointRounding.AwayFromZero)));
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

    /// <summary>Evaluarea Națională (end of grade 8): enrolment, attendance, mean final average, share with at least 5.</summary>
    public static ExamResultsBuilder NationalEvaluation(IRawStore raw) => new(raw, NationalEvaluationSpec);

    /// <summary>Bacalaureat, sessions 1 (June–July) and 2 (August): enrolment, attendance, candidates passed and the pass rate.</summary>
    public static ExamResultsBuilder Baccalaureate(IRawStore raw) => new(raw, BaccalaureateSpec);

    public static ExamSpec NationalEvaluationSpec { get; } = new(
        "ro-national-evaluation",
        "Evaluarea Națională",
        "National evaluation (grade 8): results per municipality (UAT)",
        "Results of the Evaluarea Națională at the end of grade 8 (Romanian, mathematics and, for minority-language schools, the mother tongue) per municipality, town and commune, by the location of the candidates' schools: candidates, the mean final average and the share with an average of at least 5, from the Ministry of Education's pseudonymised candidate records. County and national values are computed by Locatrix from the counts.",
        ["education", "exams", "evaluarea nationala", "grade 8", "uat"],
        ["evaluare", "evaluarea"],
        [
            new("Evaluarea Națională",
                title => NameNormalizer.Key(title).Contains("EVALUARE", StringComparison.Ordinal) && NameNormalizer.Key(title).Contains("NATIONAL", StringComparison.Ordinal),
                ExamFileParser.NationalEvaluationLayouts,
                ExamFileParser.ParseNationalEvaluation,
                [
                    new(new IndicatorDefinition("en_candidates_enrolled", "Candidates enrolled",
                        "Grade 8 graduates enrolled for the Evaluarea Națională at a school in the area.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Enrolled),
                    new(new IndicatorDefinition("en_candidates_present", "Candidates present",
                        "Enrolled candidates who sat every test and so have a final average (absent or eliminated at any test: no average).", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Present),
                    new(new IndicatorDefinition("en_candidates_average_5", "Candidates with an average of at least 5",
                        "Present candidates whose final average (after appeals) is 5 or more.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Present, t => t.Passed),
                    new(new IndicatorDefinition("en_share_average_5", "Share of candidates with an average of at least 5",
                        "Candidates with a final average of 5 or more, as a share of the candidates present (the Ministry's measure).", "%", Aggregation.None, 1, Derived,
                        Direction: IndicatorDirection.HigherIsBetter),
                        ExamBase.Present, t => 100.0 * t.Passed / t.Present),
                    new(new IndicatorDefinition("en_mean_average", "Mean final average",
                        "Mean of the present candidates' final averages (after appeals), on the 1–10 scale.", "points (1–10)", Aggregation.None, 2, Derived,
                        Direction: IndicatorDirection.HigherIsBetter),
                        ExamBase.Present, t => t.GradeSum / t.Present),
                ],
                Required: true),
        ],
        [
            "Final average (MEDIA): the mean of the final grades (NOTA FINALA, i.e. after appeals) in Romanian, mathematics and, where taken, the mother tongue, truncated to 2 decimals; the file gives it only for candidates present at every test (checked on every record).",
            "\"Present\" follows the Ministry: candidates who sat every test (2026: 143,251 of 148,268 enrolled, edu.ro).",
            "2014: the file (package evaluare-2014, CC BY 4.0) names the county, not the school, and lists only the candidates with an average (MEDIA EN, not stated to be after appeals): county and national values only, and no candidates enrolled. The OGL-ROU-1.0 package of 2014 links only to date.edu.ro, which did not answer (2026-12-03).",
            "Direction (ADR-0015): a higher share of averages of at least 5 and a higher mean are better: they measure how many pupils reach the level the national exam sets; compared with the national value. Counts have no direction.",
        ]);

    public static ExamSpec BaccalaureateSpec { get; } = new(
        "ro-baccalaureate",
        "Bacalaureat",
        "Baccalaureate: results per municipality (UAT)",
        "Results of the Bacalaureat per municipality, town and commune, by the location of the candidates' high schools, for the first (June–July) and the second (August) session separately: candidates enrolled, present and passed, and the pass rate, from the Ministry of Education's pseudonymised candidate records. County and national values are computed by Locatrix from the counts.",
        ["education", "exams", "bacalaureat", "high school", "uat"],
        ["bacalaureat"],
        [
            new("Bacalaureat session 1", IsFirstSessionBaccalaureate, ExamFileParser.BaccalaureateLayouts, ExamFileParser.ParseBaccalaureate,
                [
                    new(new IndicatorDefinition("bac_candidates_enrolled", "Candidates enrolled",
                        "Candidates enrolled for the first session of the Bacalaureat from a high school in the area (current and earlier graduating classes).", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Enrolled),
                    new(new IndicatorDefinition("bac_candidates_present", "Candidates present",
                        "Enrolled candidates not absent; candidates eliminated for fraud attempts count as present, as in the Ministry's figures.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Present),
                    new(new IndicatorDefinition("bac_candidates_passed", "Candidates passed",
                        "Present candidates with the final status \"Promovat\" (after appeals).", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Present, t => t.Passed),
                    new(new IndicatorDefinition("bac_pass_rate", "Pass rate",
                        "Candidates passed as a share of the candidates present, eliminated ones included (the Ministry's definition).", "%", Aggregation.None, 1, Derived,
                        Direction: IndicatorDirection.HigherIsBetter),
                        ExamBase.Present, t => 100.0 * t.Passed / t.Present),
                ],
                Required: true),
            new("Bacalaureat session 2", IsSecondSessionBaccalaureate, ExamFileParser.BaccalaureateLayouts, ExamFileParser.ParseBaccalaureate,
                [
                    new(new IndicatorDefinition("bac_s2_candidates_enrolled", "Session 2: candidates enrolled",
                        "Candidates enrolled for the second (August) session of the Bacalaureat from a high school in the area: mostly candidates who failed or missed session 1, and some who sit the exam for the first time.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Enrolled),
                    new(new IndicatorDefinition("bac_s2_candidates_present", "Session 2: candidates present",
                        "Session 2 candidates not absent; eliminated candidates count as present.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Present),
                    new(new IndicatorDefinition("bac_s2_candidates_passed", "Session 2: candidates passed",
                        "Present session 2 candidates with the final status \"Promovat\" (after appeals).", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Present, t => t.Passed),
                    new(new IndicatorDefinition("bac_s2_pass_rate", "Session 2: pass rate",
                        "Session 2 candidates passed as a share of those present, eliminated ones included. Not comparable with the session 1 rate: session 2 candidates are mostly those who failed before.", "%", Aggregation.None, 1, Derived,
                        Direction: IndicatorDirection.HigherIsBetter),
                        ExamBase.Present, t => 100.0 * t.Passed / t.Present),
                ],
                Required: false,
                LinkedPart: "Bacalaureat session 1"),
        ],
        [
            "Sessions 1 (June–July) and 2 (August) are published as separate indicators and never added: a candidate of both sessions counts once in each. Candidate codes do link the two sessions of a year (2025: 18,759 of 30,279 session 2 codes are in session 1, all with the same school, class, specialisation and graduating class, and all but 2 not passed there), but 38 % of session 2 candidates have no session 1 record, so a combined rate is not published.",
            "Status is the final result after appeals; \"Promovat\" needs at least 5 in every written test and an average of at least 6 (checked on every record). The pass rate follows the Ministry: \"rata de promovare se calculează din totalul candidaților prezenți, incluzând în această categorie și candidații eliminați\" (edu.ro, 2026).",
            "All graduating classes are counted (the current one and earlier ones), as in the Ministry's headline rate.",
            "No mean grade is published: the file gives an average only for candidates who passed.",
            "Direction (ADR-0015): a higher pass rate is better: it is the share of candidates who obtain the diploma; compared with the national value. Counts have no direction.",
        ]);

    /// <summary>"Rezultate Bacalaureat sesiunea 1- 2026", "… Sesiunea I 2022", "… sesiunea iunie 2025", "… 2024 sesiunea 1"; not session 2/II.</summary>
    public static bool IsFirstSessionBaccalaureate(string title)
    {
        var key = NameNormalizer.Key(title);
        return key.Contains("BACALAUREAT", StringComparison.Ordinal) && FirstSessionRegex().IsMatch(key);
    }

    /// <summary>"Rezultate Bacalaureat sesiunea 2- 2025", "… Sesiunea II 2014", "… 2018 sesiunea II", "… - sesiunea 2 - 2021".</summary>
    public static bool IsSecondSessionBaccalaureate(string title)
    {
        var key = NameNormalizer.Key(title);
        return key.Contains("BACALAUREAT", StringComparison.Ordinal) && SecondSessionRegex().IsMatch(key);
    }

    /// <summary>The exam year in a package title ("Rezultate la Evaluarea Nationala 2026" → 2026), or null.</summary>
    public static int? YearOf(string title)
    {
        var years = YearRegex().Matches(title).Select(m => int.Parse(m.Value, CultureInfo.InvariantCulture)).Distinct().ToList();
        return years.Count == 1 ? years[0] : null;
    }

    /// <summary>
    /// The file of a package to read: hosted on data.gov.ro (older packages also link to date.edu.ro, which no longer
    /// answers), in the first format of <see cref="ExamTables.Extensions"/> it offers. Null when there is none.
    /// </summary>
    public static CkanResource? FileOf(CkanPackage package) =>
        ExamTables.Extensions
            .Select(ext => package.Resources.FirstOrDefault(r =>
                r.Url.StartsWith(DataGovRo, StringComparison.OrdinalIgnoreCase) && r.Url.EndsWith(ext, StringComparison.OrdinalIgnoreCase)))
            .FirstOrDefault(r => r is not null);

    /// <summary>
    /// A file whose schools are internal numbers (<see cref="ExamFileParser.BaccalaureateInternalSchoolLayout"/>), read
    /// through <paramref name="linkedPath"/>, the file of <paramref name="linkedPart"/> for the same year: published only
    /// when every number maps one-to-one to a SIIIR code (<see cref="ExamSchoolCodeMap"/>). The outcome is reported either
    /// way (info <c>exam.school_code_map</c>), and a year left out is also stated in the dataset notes. Returns whether
    /// the file has that layout.
    /// </summary>
    private static (ExamFile? Exam, bool InternalNumbers) ParseThroughLinkedPart(
        string path, string? linkedPath, string linkedPart, string label, IssueLog issues, List<string> notes)
    {
        foreach (var table in ExamTables.Read(path))
        {
            if (ExamSchoolCodeMap.Link(table, linkedPath is null ? [] : ExamTables.Read(linkedPath)) is not { } map)
            {
                continue;
            }

            var how = $"its file gives each school as the exam application's internal number (SCOALA), not the SIIIR code; the numbers were linked to SIIIR codes through the candidate codes it shares with the {linkedPart} file of the same year{(linkedPath is null ? " (not read: none could be read)" : "")}";
            if (!map.IsOneToOne)
            {
                issues.Info("exam.school_code_map", $"{label}: not published: {how}, and the link is not one-to-one: {map.Describe()}.");
                notes.Add($"{label} is not published: {how}, and not every number maps to exactly one SIIIR code ({map.Describe(examples: 0)}; details in the build report).");
                return (null, true);
            }

            issues.Info("exam.school_code_map", $"{label}: {how}; every number maps one-to-one: {map.Describe()}.");
            var schools = map.OneToOne;
            return (ExamTables.Read(path).Select(rows => ExamFileParser.ParseBaccalaureate(rows, issues, label, schools)).FirstOrDefault(e => e is not null), true);
        }

        return (null, false);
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
        CkanClient ckan, BuildContext context, CancellationToken ct)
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
            var year = SchoolNetworkBuilder.SchoolYearOf(package.Title) ?? SchoolNetworkBuilder.SchoolYearOf(package.Name);
            var resource = ExamTables.Extensions[..2]
                .Select(ext => package.Resources.FirstOrDefault(r =>
                    r.Url.StartsWith(DataGovRo, StringComparison.OrdinalIgnoreCase) && r.Url.EndsWith(ext, StringComparison.OrdinalIgnoreCase)))
                .FirstOrDefault(r => r is not null);
            if (year is null || resource is null)
            {
                continue;
            }

            var file = await context.Raw.GetAsync("data-gov-ro", resource.Url, ct);
            var codes = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var table in ExamTables.Read(file.Path))
            {
                foreach (var (code, siruta) in SchoolDirectory.ReadCodes(table, context.Issues, year))
                {
                    codes.TryAdd(code, siruta);
                }
            }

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

    private async Task<List<CkanPackage>> SearchAsync(CkanClient ckan, CancellationToken ct)
    {
        var packages = new Dictionary<string, CkanPackage>(StringComparer.Ordinal);
        foreach (var query in spec.Queries)
        {
            foreach (var package in await ckan.PackageSearchAsync(query, $"organization:{Organization}", rows: 200, ct))
            {
                packages.TryAdd(package.Name, package);
            }
        }

        return [.. packages.Values.OrderBy(p => p.Name, StringComparer.Ordinal)];
    }

    /// <summary>
    /// The packages of one part per exam year, in the order they are tried: CC BY 4.0 first, then by name. Packages under
    /// another licence, without a single year in the title, or without a readable file on data.gov.ro are reported.
    /// </summary>
    private static Dictionary<int, List<Edition>> Discover(ExamPart part, List<CkanPackage> packages, IssueLog issues)
    {
        var editions = new Dictionary<int, List<Edition>>();
        var otherLicence = new List<string>();
        foreach (var package in packages.Where(p => part.IsPackageTitle(p.Title))
                     .OrderBy(p => Array.IndexOf(Licences, p.LicenseId) is var i && i < 0 ? int.MaxValue : i)
                     .ThenBy(p => p.Name, StringComparer.Ordinal))
        {
            if (!Licences.Contains(package.LicenseId))
            {
                otherLicence.Add($"{package.Name} ({package.LicenseId})");
                continue;
            }

            if (YearOf(package.Title) is not { } year)
            {
                issues.Info("source.year_skipped", $"{part.Name}: package {package.Name} has no single year in its title; not read.");
                continue;
            }

            if (FileOf(package) is not { } resource)
            {
                var hosts = string.Join(", ", package.Resources.Select(r => Uri.TryCreate(r.Url, UriKind.Absolute, out var u) ? u.Host : r.Url).Distinct());
                issues.Info("source.year_skipped",
                    $"{part.Name} {year}: package {package.Name} has no {string.Join("/", ExamTables.Extensions)} file on data.gov.ro (files on: {hosts}); not read.");
                continue;
            }

            (editions.TryGetValue(year, out var list) ? list : editions[year] = []).Add(new Edition(package, resource, package.LicenseId!));
        }

        if (otherLicence.Count > 0)
        {
            issues.Info("source.year_skipped", $"{part.Name}: packages not under CC BY 4.0 or OGL-ROU-1.0, not read: {string.Join(", ", otherLicence)}.");
        }

        return editions;
    }

    private sealed record Edition(CkanPackage Package, CkanResource Resource, string Licence);

    [GeneratedRegex(@"\bSESIUNEA\s*(I|1|IUNIE)\b")]
    private static partial Regex FirstSessionRegex();

    [GeneratedRegex(@"\bSESIUNEA\s*(II|2|AUGUST)\b")]
    private static partial Regex SecondSessionRegex();

    [GeneratedRegex(@"\b20\d{2}\b")]
    private static partial Regex YearRegex();
}
