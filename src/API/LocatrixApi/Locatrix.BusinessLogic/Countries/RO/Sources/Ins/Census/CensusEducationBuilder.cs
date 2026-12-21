using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>
/// Residents aged 10 and over by highest completed level of education (<c>ro-census-education</c>) from the last two
/// censuses: 2011 per municipality (UAT), county and country (table 16 of RPL2011), 2021 per county and country only
/// (table 3.3.2 of RPL2021; INS publishes no 2021 education table per UAT, and none is estimated).
/// <para>
/// The 2011 table covers ages 10 and over; the 2021 one covers every age. Nobody under 10 has finished lower secondary
/// school or a higher level (INS table 3.6 gives "-" for those ages), so those levels mean the same in both. The people
/// aged 10 and over of 2021 are INS's age bands (table 1.03) without 0–4 and 5–9, and those with less than primary school
/// are what is left of them: INS mixes them with younger children in its columns "preschool" and "no school completed".
/// </para>
/// </summary>
public sealed class CensusEducationBuilder : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public const string Id = "ro-census-education";

    public const string Period2011 = "2011";

    public const string ResultsPage2011 = "https://www.recensamantromania.ro/rpl-2011/rezultate-2011/";

    /// <summary>The flag on every 2021 value: the census was taken in another way than in 2011 (a break in series).</summary>
    public const string BreakFlag = "census_method";

    public const string BreakLabel = "break in series: the 2021 census combined administrative registers with online and interview answers; in 2011 census takers filled in forms and registers only covered people missed";

    /// <summary>The build-report code of the 2021 illiteracy counts that are not published (<see cref="ReportIlliterates"/>).</summary>
    public const string IlliteracyCode = "census.illiteracy_2021";

    public static readonly IReadOnlyList<IndicatorDefinition> Indicators =
    [
        Count("population_10_plus", "Residents aged 10 and over (census)",
            "Residents aged 10 and over at the census: the people the levels of education are counted among. 2011: INS's total; 2021: INS's residents less its age bands 0–4 and 5–9."),
        Count("higher_education", "Residents with higher education (census)",
            "Residents aged 10 and over whose highest completed level is university: short or long degree courses, bachelor's, master's, doctorate (INS: învățământ superior).", "population_10_plus"),
        Count("bachelor_level", "Residents with a first university degree as highest level (census)",
            "Of the residents with higher education, those whose highest completed level is a first degree: bachelor's, the older long courses and university colleges, without a master's or doctorate (INS: universitar de licență)."),
        Count("post_secondary", "Residents with post-secondary non-university education (census)",
            "Residents aged 10 and over whose highest completed level is a post-secondary or foremen's school (INS: postliceal și de maiștri).", "population_10_plus"),
        Count("upper_secondary", "Residents with upper secondary education (census)",
            "Residents aged 10 and over whose highest completed level is high school or a vocational or apprentice school: the sum of INS's two columns, made by Clar. Post-secondary schools are not included.", "population_10_plus"),
        Count("high_school", "Residents with high school as highest level (census)",
            "Residents aged 10 and over whose highest completed level is high school (INS: liceal).", "upper_secondary"),
        Count("vocational_school", "Residents with vocational school as highest level (census)",
            "Residents aged 10 and over whose highest completed level is a vocational or apprentice school (INS: profesional și de ucenici).", "upper_secondary"),
        Count("lower_secondary_or_less", "Residents with at most lower secondary education (census)",
            "Residents aged 10 and over whose highest completed level is lower secondary school (gimnaziu), primary school or less than that: the sum of the three groups, made by Clar. It includes children aged 10 to 14 who are still at school.", "population_10_plus") with { Direction = IndicatorDirection.LowerIsBetter },
        Count("lower_secondary", "Residents with lower secondary school as highest level (census)",
            "Residents aged 10 and over whose highest completed level is lower secondary school, grades 5 to 8 (INS: gimnazial).", "lower_secondary_or_less") with { Direction = IndicatorDirection.LowerIsBetter },
        Count("primary", "Residents with primary school as highest level (census)",
            "Residents aged 10 and over whose highest completed level is primary school, grades 1 to 4 (INS: primar).", "lower_secondary_or_less") with { Direction = IndicatorDirection.LowerIsBetter },
        Count("less_than_primary", "Residents with less than primary school completed (census)",
            "Residents aged 10 and over who have not completed primary school. 2011: INS's column \"no school completed\"; 2021: the residents aged 10 and over less those with a completed level from primary school up.", "lower_secondary_or_less") with { Direction = IndicatorDirection.LowerIsBetter },
        Count("illiterate", "Illiterate residents (census 2011)",
            "Residents aged 10 and over who cannot read and write, or can only read (INS: persoane analfabete). Only from the 2011 census.") with { Direction = IndicatorDirection.LowerIsBetter },
    ];

    /// <summary>
    /// The columns of table 16 as <see cref="CensusTableBuilder.Match"/> checks them: every row's levels add up to its total, the secondary
    /// schools to the secondary total. Its ids are INS's columns, not this dataset's indicators.
    /// </summary>
    public static readonly CensusTableSpec Spec2011 = new(
        Id, CensusEducationTables.Table2011, null, CensusTableLayout.CountyRows, [], "", "", Categories.Education, [],
        [.. CensusEducationTables.Columns2011.Select(c => new IndicatorDefinition(c, c, "", "persons", Aggregation.Sum, 0, []))],
        [Identity("population_10_plus", "higher_education", "post_secondary", "secondary", "primary", "no_school"), Identity("secondary", "high_school", "vocational_school", "lower_secondary")],
        [], OneConfidentialIssue: true);

    public string DatasetId => Id;

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public DatasetChecks Checks
    {
        get
        {
            var all = Indicators.Select(i => i.Id).ToList();
            List<string> hiddenInPlaces = ["post_secondary", "illiterate"]; // INS hides 20 and 40 of their UAT cells ("*")
            return new DatasetChecks(
                Id,
                [new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, all, null, IssueSeverity.Warning), new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, all, null, IssueSeverity.Warning)],
                [new RangeCheck(all, 0, null, null, IssueSeverity.Error)],
                [
                    new CoverageCheck(GeoLevels.Lau, 3180, [.. all.Except(hiddenInPlaces)], null, IssueSeverity.Warning),
                    new CoverageCheck(GeoLevels.Lau, 3140, hiddenInPlaces, null, IssueSeverity.Warning),
                    new CoverageCheck(GeoLevels.Nuts3, 42, all, null, IssueSeverity.Error),
                    new CoverageCheck(GeoLevels.Country, 1, all, null, IssueSeverity.Error),
                ],
                [],
                Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));
        }
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var (source2011, source2021) = (SourceRegistry.InsCensus2011.Id, SourceRegistry.InsCensus.Id);

        var page2011 = await context.Raw.GetAsync(source2011, ResultsPage2011, ct);
        var url2011 = CensusEducationTables.FindTable2011(await File.ReadAllTextAsync(page2011.Path, ct));
        var file2011 = await context.Raw.GetAsync(source2011, url2011, ct);
        var rows2011 = XlsReader.ReadSheets(file2011.ReadAllBytes())[0].Rows;

        var page2021 = await context.Raw.GetAsync(source2021, CensusAgeBuilder.ResultsPage, ct);
        var html2021 = await File.ReadAllTextAsync(page2021.Path, ct);
        var url2021 = CensusTableBuilder.FindTableFile(html2021, "3.03.1");
        var file2021 = await context.Raw.GetAsync(source2021, url2021, ct);
        var ageUrl = CensusAgeBuilder.FindTable(html2021, "1.03");
        var ages = XlsReader.ReadSheets((await context.Raw.GetAsync(source2021, ageUrl, ct)).ReadAllBytes());
        var rows2021 = XlsxReader.StreamRows(file2021.Path, 1).ToList();
        context.RowsRead = rows2011.Count + rows2021.Count;

        var (national, counties) = CensusEducationTables.Read2021(rows2021);
        List<Observation> observations =
        [
            .. Levels2011(CensusEducationTables.Read2011(rows2011, context.Issues), context.Geography, context.Issues),
            .. Levels2021(
                national, counties, CensusAgeBuilder.ReadNational(CensusAgeBuilder.Sheet(ages, "1 03 1").Rows),
                CensusAgeBuilder.ReadBlocks(CensusAgeBuilder.Sheet(ages, "1 03 2").Rows).Select(b => b.County), context.Geography, context.Issues),
        ];
        var (men, women) = CensusEducationTables.ReadIlliterates2021(XlsxReader.StreamRows(file2021.Path, 0).ToList());
        ReportIlliterates(men, women, context.Issues);

        var draft = new DatasetDraft(
            Id,
            "Census: residents by level of education",
            "Residents aged 10 and over by the highest level of education they completed, from higher education to less than primary school, at the censuses of 2011 (every municipality, town and commune, county and the country) and 2021 (counties and the country). INS publishes no 2021 education table for municipalities.",
            Categories.Education, ["education", "attainment", "literacy", "census", "uat"],
            [source2011, source2021, SirutaRegister.Source.Id], TemporalResolution.Snapshot, "Every 10 years (census)",
            Indicators, [ResultsPage2011, url2011, CensusAgeBuilder.ResultsPage, url2021, ageUrl],
            file2011.RetrievedAt > file2021.RetrievedAt ? file2011.RetrievedAt : file2021.RetrievedAt, null, Notes,
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [BreakFlag] = BreakLabel },
            SeriesBreakFlags: [BreakFlag]);
        return new DatasetBuildOutput(draft, observations);
    }

    private static readonly IReadOnlyList<string> Notes =
    [
        "2011: INS, Recensământul populației și locuințelor 2011, final results, table 16, \"Populația stabilă de 10 ani și peste pe sexe, după nivelul de educație – județe, municipii, orașe, comune\" (reference date 20 October 2011).",
        "2021: INS, Recensământul populației și locuințelor din anul 2021, date definitive: table 3.3.2, \"Populația rezidentă după limba maternă și nivelul de educație al instituției de învățământ absolvite, pe județe\", and table 1.03 for the age bands (reference date 1 December 2021).",
        "Municipalities have values only for 2011. INS published the 2021 levels of education only per county, so a municipality's level of education here is ten years older than its other census figures. Clar does not estimate 2021 values for municipalities.",
        "Both censuses count people where they usually live (12 months or more) and use the same levels. The 2021 table covers every age: Clar takes the residents aged 10 and over from INS's age bands, and counts as \"less than primary school\" those of them with no completed level from primary school up. The very few children under 10 whom INS lists with primary school completed are counted under primary.",
        "The two censuses were taken differently: in 2011 census takers visited people and filled in forms, with administrative sources only for people missed; in 2021 the census worked by combining administrative registers with online answers and interviews. Part of the change between them may come from that, so the 2021 values are marked as a break in the series.",
        "The 2021 count of illiterate residents is not published here. In INS's tables almost no illiterate woman has a known mother tongue or ethnicity, and there are fewer illiterate women than men, the opposite of 2011; the count of women looks incomplete.",
        "INS hides some small values as confidential (\"*\"); those values are left out, the rest of the row is kept. Bucharest is a single value (one UAT); the 2011 table's six sectors are only used to check it.",
        "Places are matched by name within their county, because the tables give no SIRUTA codes. Clar checks that the levels add up to each total, men and women to both sexes, municipalities to their county and counties to the country.",
    ];

    /// <summary>The published levels of 2011: table 16 matched to places and checked (<see cref="CensusTableBuilder.Match"/>).</summary>
    public static IEnumerable<Observation> Levels2011(CensusTableData table, GeographyReference geography, IssueLog issues) =>
        CensusTableBuilder.Match(CensusEducationTables.WithSirutaNames(table, issues), Spec2011, geography, issues, Period2011)
            .GroupBy(o => o.GeoId, StringComparer.Ordinal)
            .SelectMany(place =>
            {
                var column = place.ToDictionary(o => o.IndicatorId, o => o.Value, StringComparer.Ordinal);
                double? Of(string id) => column.TryGetValue(id, out var value) ? value : null;
                return Levels(place.Key, Period2011, null, Of, Of("population_10_plus"), Of("no_school"));
            });

    /// <summary>
    /// The published levels of 2021 for the counties and the country. <paramref name="agesNational"/> and
    /// <paramref name="agesCounties"/> are the rows of table 1.03 (total, then 5-year bands from 0–4).
    /// </summary>
    public static IReadOnlyList<Observation> Levels2021(
        CensusRow national, IReadOnlyList<CensusRow> counties, CensusRow agesNational, IEnumerable<CensusRow> agesCounties,
        GeographyReference geography, IssueLog issues)
    {
        var observations = new List<Observation>();
        string? CountyId(CensusRow row) => geography.Matcher.MatchName(GeoLevels.Nuts3, row.Label).Entity?.Id;
        var ages = agesCounties.Select(a => (Id: CountyId(a), Row: a)).Where(a => a.Id is not null).ToDictionary(a => a.Id!, a => a.Row, StringComparer.Ordinal);
        var sums = new double[CensusEducationTables.Columns2021.Count];
        var matched = new HashSet<string>(StringComparer.Ordinal);

        void Add(CensusRow row, string geoId, CensusRow? age)
        {
            double? Of(string id) => row.Values[ColumnOf(id)];
            CheckTotal(row, "resident_population", ["higher_education", "post_secondary", "secondary", "primary", "preschool", "no_school", "under_2"], issues);
            CheckTotal(row, "secondary", ["high_school", "vocational_school", "lower_secondary"], issues);
            if (age is null || age.Values[0] is not { } residents || age.Values[1] is not { } under5 || age.Values[2] is not { } from5To9)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"Census table {CensusEducationTables.Table2021}, {row.Label}: table 1.03 gives no residents aged 0–9, so the 2021 levels of education are left out.", geoId);
                return;
            }

            if (residents != Of("resident_population"))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"Census table {CensusEducationTables.Table2021}, {row.Label}: its total ({Text(Of("resident_population"))}) is not the residents of table 1.03 ({Text(residents)}).", geoId);
            }

            var aged10 = residents - under5 - from5To9;
            var rest = aged10 - (Of("higher_education") + Of("post_secondary") + Of("secondary") + Of("primary"));
            if (rest is < 0 || rest > Of("preschool") + Of("no_school"))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"Census table {CensusEducationTables.Table2021}, {row.Label}: {Text(rest)} residents aged 10 and over are left without a completed level, against {Text(Of("preschool") + Of("no_school"))} of all ages in INS's columns.", geoId);
            }

            observations.AddRange(Levels(geoId, CensusAgeBuilder.Period, BreakFlag, id => id == "illiterate" ? null : Of(id), aged10, rest));
        }

        foreach (var row in counties)
        {
            if (CountyId(row) is not { } id || !matched.Add(id))
            {
                issues.Warning(IssueCodes.GeoUnmatched, $"Census table {CensusEducationTables.Table2021}: '{row.Label}' matches no county, or one already read; left out.");
                continue;
            }

            for (var i = 0; i < sums.Length; i++)
            {
                sums[i] += row.Values[i] ?? double.NaN;
            }

            Add(row, id, ages.GetValueOrDefault(id));
        }

        var expected = geography.AtLevel(GeoLevels.Nuts3).Count();
        if (matched.Count != expected)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"Census table {CensusEducationTables.Table2021} has {matched.Count} matched counties; the geography has {expected}.");
        }

        for (var i = 0; i < sums.Length; i++)
        {
            if (national.Values[i] is { } value && Math.Abs(sums[i] - value) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"Census table {CensusEducationTables.Table2021}, {CensusEducationTables.Columns2021[i]}: the national value ({Text(value)}) differs from the sum of the county rows ({Text(sums[i])}).");
            }
        }

        Add(national, geography.CountryCode, agesNational);
        return observations;
    }

    /// <summary>
    /// Why the 2021 illiterates are not published, with INS's figures: nearly every illiterate woman is in the row
    /// "mother tongue not available", while most illiterate men have one, so the women with an answer were not counted.
    /// </summary>
    public static void ReportIlliterates(CensusIlliterates men, CensusIlliterates women, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(men);
        ArgumentNullException.ThrowIfNull(women);
        ArgumentNullException.ThrowIfNull(issues);
        issues.Warning(IlliteracyCode,
            $"Census 2021, table 3.3.1: {Text(women.Total)} illiterate women, of whom {Text(women.Total - women.LanguageUnknown)} have a known mother tongue, against {Text(men.Total - men.LanguageUnknown)} of {Text(men.Total)} illiterate men. "
            + "The count of illiterate women looks incomplete in INS's tables (2.14, 3.3 and 3.7), so the 2021 illiterate residents are not published; 2011 is.");
    }

    /// <summary>One place's published levels. A group with a hidden part has no value (nothing is filled).</summary>
    private static IEnumerable<Observation> Levels(string geoId, string period, string? flag, Func<string, double?> of, double? aged10, double? lessThanPrimary)
    {
        (string Id, double? Value)[] values =
        [
            ("population_10_plus", aged10),
            ("higher_education", of("higher_education")),
            ("bachelor_level", of("bachelor_level")),
            ("post_secondary", of("post_secondary")),
            ("upper_secondary", of("high_school") + of("vocational_school")),
            ("high_school", of("high_school")),
            ("vocational_school", of("vocational_school")),
            ("lower_secondary_or_less", of("lower_secondary") + of("primary") + lessThanPrimary),
            ("lower_secondary", of("lower_secondary")),
            ("primary", of("primary")),
            ("less_than_primary", lessThanPrimary),
            ("illiterate", of("illiterate")),
        ];
        return values.Where(v => v.Value is not null).Select(v => new Observation(v.Id, geoId, period, v.Value!.Value, flag));
    }

    private static void CheckTotal(CensusRow row, string total, string[] parts, IssueLog issues)
    {
        var sum = parts.Sum(p => row.Values[ColumnOf(p)] ?? double.NaN);
        if (row.Values[ColumnOf(total)] is { } value && Math.Abs(sum - value) > 0.5)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"Census table {CensusEducationTables.Table2021}, {row.Label}: {string.Join(" + ", parts)} ({Text(sum)}) differ from {total} ({Text(value)}).");
        }
    }

    private static int ColumnOf(string id) => Enumerable.Range(0, CensusEducationTables.Columns2021.Count).Single(i => CensusEducationTables.Columns2021[i] == id);

    private static (int Total, int[] Parts) Identity(string total, params string[] parts)
    {
        var columns = CensusEducationTables.Columns2011.ToList();
        return (columns.IndexOf(total), [.. parts.Select(p => columns.IndexOf(p))]);
    }

    private static IndicatorDefinition Count(string id, string name, string description, string? partOf = null) =>
        new(id, name, description, "persons", Aggregation.Sum, 0, []) { PartOf = partOf };

    private static string Text(double? value) => value?.ToString("#,0", CultureInfo.InvariantCulture) ?? "*";
}
