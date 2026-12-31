using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>Whose budgets a dataset publishes.</summary>
public enum LocalBudgetLevel
{
    /// <summary>Municipalities, towns and communes (sections B–D), with county and national sums.</summary>
    Uat,

    /// <summary>The county councils (section A), one per county, and the Ministry's national total when it adds up.</summary>
    CountyCouncil,
}

/// <summary>Which lines a dataset publishes.</summary>
public enum LocalBudgetView
{
    /// <summary>Totals and the main lines, every year.</summary>
    Headline,

    /// <summary>Every revenue line, 2006 on (budget classification in force since 2006).</summary>
    Revenue,

    /// <summary>Every expenditure line by economic title, 2006 on.</summary>
    Titles,

    /// <summary>Every expenditure line by functional part and chapter, 2006 on.</summary>
    Chapters,

    /// <summary>Every line of the 1999–2005 tables (old budget classification).</summary>
    Old,
}

/// <summary>A break in the series of some lines; <paramref name="Level"/> is null when it holds for both levels.</summary>
/// <param name="Lines">The indicator ids that carry it, of the headline and the detail views.</param>
public sealed record LocalBudgetBreak(LocalBudgetLevel? Level, IReadOnlyList<string> Lines, SeriesBreak Break);

public sealed record LocalBudgetDatasetSpec(
    string Id, LocalBudgetLevel Level, LocalBudgetView View, string Title, string Description, string Category, IReadOnlyList<string> Tags);

/// <summary>
/// Local budget execution from the Ministry of Development, Public Works and Administration (MDLPA, formerly MDRAP):
/// "Situația privind execuția veniturilor și cheltuielilor bugetelor locale pe unități administrativ-teritoriale", one
/// workbook per year (1999–2014 and 2024 on data.gov.ro, 2015–2023 and 2025 on the Ministry's own site). Ten datasets share one reading of the workbooks
/// (<see cref="LocalBudgetSource"/>): for the UATs and for the county councils, the main lines, every revenue line, every
/// expenditure line by economic title and by functional chapter (2006 on), and every line of the 1999–2005 tables.
/// </summary>
/// <param name="headlineId">The id of the headline dataset of the same level, where the workbooks' checks are reported in full.</param>
public sealed partial class LocalBudgetBuilder(LocalBudgetSource source, LocalBudgetDatasetSpec spec, string headlineId) : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    private const string Lei = "lei";

    /// <summary>How many places the negative-totals issue names.</summary>
    public const int NamedPlaces = 5;

    /// <summary>
    /// A budget's total revenue, own revenue and total expenditure are never below zero (ADR-0055 amendment): the
    /// Ministry's tables hold a few that are (research 2026-12-17, money.md §5: Moldovița's total revenue in 2018, Cătina's
    /// expenditure in 2018 and 2019, Sâg's own revenue in 2020), published as given and named in one warning of the
    /// headline dataset. Single lines may be negative (recovered payments), so the detail views declare nothing.
    /// </summary>
    public DatasetChecks? Checks => spec.View != LocalBudgetView.Headline
        ? null
        : new DatasetChecks(DatasetId, [],
            [new RangeCheck([Revenue(spec.Level).Id, OwnRevenue(spec.Level).Id, Expenditure(spec.Level).Id], 0, null, null, IssueSeverity.Warning, NamedPlaces)],
            [], [], Candidates(spec).ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public string DatasetId => spec.Id;

    /// <summary>The lines of the view (headline: its computed lines); a build publishes those with a value in a year read.</summary>
    public IReadOnlyCollection<string> IndicatorIds => [.. Candidates(spec).Select(i => i.Id)];

    public LocalBudgetDatasetSpec Spec => spec;

    /// <summary>
    /// A line's name in the datasets of a level: the county councils' names say whose budget it is ("County council: Capital
    /// expenditure"), so they are told apart from the same line of the municipalities wherever names stand without their dataset.
    /// </summary>
    private static string NameOf(LocalBudgetLevel level, string line) => level == LocalBudgetLevel.CountyCouncil ? $"County council: {line}" : line;

    public static IndicatorDefinition Revenue(LocalBudgetLevel level) => new(
        "local_budget_revenue", NameOf(level, "Local budget revenue"),
        "Revenue of the budget collected in the year (execution on 31 December): \"Venituri totale\" in the Ministry's table, own revenue plus amounts shared from income tax and VAT, subsidies, transfers and EU or donor funds. 1999–2025.",
        Lei, Aggregation.Sum, 0, DerivedOf(level));

    public static IndicatorDefinition OwnRevenue(LocalBudgetLevel level) => new(
        "local_budget_own_revenue", NameOf(level, "Own revenue (venituri proprii)"),
        "Own revenue as the Ministry reports it (\"Venituri proprii\"): local taxes and fees, other own revenue, capital revenue, and the shares of income tax the budget receives (cote and sume defalcate), as Law 273/2006 art. 5(1)(a) defines own revenue. 2004–2025; the 1999–2003 tables count own revenue without the shares of income and wage tax, so those years are published only in the 1999–2005 dataset (own_revenue_1999_2003).",
        Lei, Aggregation.Sum, 0, DerivedOf(level));

    public static IndicatorDefinition OwnRevenueExclIncomeTax(LocalBudgetLevel level) => new(
        "local_budget_own_revenue_excl_income_tax", NameOf(level, "Own revenue without the income-tax shares"),
        "Own revenue minus the shares and amounts of tax on personal income the table lists within it. 2006–2025: every line of budget chapter 04.02, \"Cote și sume defalcate din impozitul pe venit\" (04.02.01 cote defalcate, 04.02.04 amounts for equalisation and the amounts allocated through the county council the table lists: 04.02.05 from 2019, 04.02.06 from 2023, 04.02.07 in 2024–2025). 2004–2005 (old classification): 31.02.01 cote defalcate din impozitul pe venit, 31.02.03 amounts the county council allocated for equalisation, and 32.02 cote defalcate din impozitul pe salarii (shares of the tax on wages, a line of its own with small amounts: 2.05 million lei nationwide in 2004); in 2004 the result equals the table's current plus capital revenue (00.02 + 30.00). What is left is mainly the taxes, fees and other revenue the local authority collects itself. 2004–2025 (the 1999–2003 tables count own revenue without the shares).",
        Lei, Aggregation.Sum, 0, DerivedOf(level),
        "own revenue − the income-tax lines within it: 04.02.01, 04.02.04, 04.02.05, 04.02.06, 04.02.07 where listed (2006 on); 31.02.01, 31.02.03 and 32.02 (2004–2005)");

    /// <summary>
    /// Where a line starts another series, although its code and heading stay (ADR-0009, ADR-0106; Research 18 and 19). The labels
    /// say what the Ministry's tables show, never why: the workbooks do not. No line has two in one year.
    /// </summary>
    public static IReadOnlyList<LocalBudgetBreak> Breaks { get; } =
    [
        // Municipalities, 2017 to 2018, billion lei: education 15.7 to 4.0, personnel 20.3 to 10.4, the VAT line 17.1 to 5.0.
        new(LocalBudgetLevel.Uat, ["education", "personnel", "vat_local_decentralised", "revenue", "expenditure", "local_budget_personnel_expenditure", "local_budget_revenue", "local_budget_expenditure"],
            new(2018, "amounts_lower_2018", "break in series: in 2018 education (65.02), personnel (title 10) and the VAT line for decentralised spending (11.02.02) fall together, to between a quarter and a half of 2017, and the budget's totals with them; the Ministry's table does not say why")),

        // The councils: education 1.1 to 0.4, while their personnel, their VAT line and their totals do not fall.
        new(LocalBudgetLevel.CountyCouncil, ["education"],
            new(2018, "council_education_lower_2018", "break in series: in 2018 the county councils' education spending (65.02) falls to about a third of 2017; the Ministry's table does not say why")),

        // The county council's fund (04.02.05) is almost empty in the tables of 2019-2022 and full from 2023, so what is subtracted
        // is not the same. The councils give that money and do not receive it: their own line has no break.
        new(LocalBudgetLevel.Uat, ["local_budget_own_revenue_excl_income_tax"],
            new(2019, "county_fund_not_apart", "break in series: in 2019–2022 the Ministry's table shows almost nothing on the line of the county council's fund (04.02.05), so that money most likely stays in this amount")),
        new(LocalBudgetLevel.Uat, ["local_budget_own_revenue_excl_income_tax"],
            new(2023, "county_fund_apart", "break in series: from 2023 the Ministry's table lists the county council's fund (04.02.05) on its own line, and it is taken out of this amount")),

        // Municipalities, 2024 to 2025, billion lei: 04.02.04 from 8.2 to 9.3, 11.02.06 from 9.4 to 2.3; councils 0.5 to 1.7 and 4.0 to 1.9.
        new(null, ["own_revenue", "local_budget_own_revenue", "vat_equalisation"],
            new(2025, "equalisation_split_2025", "break in series: in 2025 more of the money for equalising budgets is on the income-tax line (04.02.04), which counts as own revenue, and much less on the VAT line (11.02.06), which does not")),
    ];

    /// <summary>The flag of a line in the year its series breaks (<see cref="Breaks"/>).</summary>
    private readonly Dictionary<(string Line, string Year), string> _flags = Breaks
        .Where(b => (b.Level ?? spec.Level) == spec.Level)
        .SelectMany(b => b.Lines.Select(line => (Key: (line, Periods.Annual(b.Break.Year)), b.Break.Code)))
        .ToDictionary(f => f.Key, f => f.Code);

    public static IndicatorDefinition Expenditure(LocalBudgetLevel level) => new(
        "local_budget_expenditure", NameOf(level, "Local budget expenditure"),
        "Expenditure paid from the budget in the year (execution on 31 December), \"Cheltuieli totale\", net of payments of earlier years recovered in the year. 1999–2025.",
        Lei, Aggregation.Sum, 0, DerivedOf(level));

    public static IndicatorDefinition Personnel(LocalBudgetLevel level) => new(
        "local_budget_personnel_expenditure", NameOf(level, "Personnel expenditure"),
        "Salaries and related contributions paid from the budget in the year: \"Cheltuieli de personal\" (title 10 since 2006). 1999–2025.",
        Lei, Aggregation.Sum, 0, DerivedOf(level));

    public static IndicatorDefinition Capital(LocalBudgetLevel level) => new(
        "local_budget_capital_expenditure", NameOf(level, "Capital expenditure"),
        "\"Cheltuieli de capital\" (title 70 since 2006): investments paid from the budget. From 2009 projects financed from EU funds (title 56, and from 2016 title 58) and from 2022 the PNRR (titles 60 and 61) are reported under their own titles, investments included, so they are not in this amount. 1999–2025.",
        Lei, Aggregation.Sum, 0, DerivedOf(level));

    public static IndicatorDefinition EuProjects(LocalBudgetLevel level) => new(
        "local_budget_eu_projects_expenditure", NameOf(level, "Expenditure on projects with non-reimbursable external (EU) funds"),
        "Title 56 \"Proiecte cu finanțare din fonduri externe nerambursabile\" and, from 2016, title 58 (the same for the 2014–2020 financial framework), which the tables do not list before (the 2015 table has title 56 only); the sum of the two titles is made by Clar. 2009–2025.",
        Lei, Aggregation.Sum, 0, DerivedOf(level));

    public static IndicatorDefinition PnrrProjects(LocalBudgetLevel level) => new(
        "local_budget_pnrr_projects_expenditure", NameOf(level, "Expenditure on PNRR projects"),
        "Titles 60 and 61: projects financed from the grant and the loan component of Romania's Recovery and Resilience Plan (PNRR); the sum of the two titles is made by Clar. 2022–2025.",
        Lei, Aggregation.Sum, 0, DerivedOf(level));

    public static IReadOnlyList<IndicatorDefinition> HeadlineIndicators(LocalBudgetLevel level) =>
        [Revenue(level), OwnRevenue(level), OwnRevenueExclIncomeTax(level), Expenditure(level), Personnel(level), Capital(level), EuProjects(level), PnrrProjects(level)];

    /// <summary>The indicator of one line of the table.</summary>
    public static IndicatorDefinition LineIndicator(BudgetLine line, LocalBudgetLevel level) => new(
        line.Id, NameOf(level, line.Name),
        $"\"{line.Heading}\"{(line.Code is null ? "" : $" ({line.Code})")} in the Ministry's table, {LocalBudgetLayouts.YearsOf(line.Id)}." +
        (line.Within ? " Part of own revenue (\"din care\"), not added to total revenue again." : "") +
        (line.Id == "recovered_payments" ? " Recovered payments are negative amounts that reduce total expenditure." : "") +
        (line.Id.StartsWith("other_", StringComparison.Ordinal) && line.Code is null ? " Everything the table does not list on its own lines; its content depends on the lines listed that year." : ""),
        Lei, Aggregation.Sum, 0, DerivedOf(level),
        Direction: line.Id == LocalBudgetLayouts.Interest.Id ? IndicatorDirection.LowerIsBetter : null); // the cost of debt (ADR-0097)

    /// <summary>Whether a dataset of this view publishes a year.</summary>
    public static bool Includes(LocalBudgetView view, string year) => view switch
    {
        LocalBudgetView.Headline => true,
        LocalBudgetView.Old => LocalBudgetLayouts.ForYear(year).OldClassification,
        _ => !LocalBudgetLayouts.ForYear(year).OldClassification,
    };

    /// <summary>Every indicator a dataset can publish: the headline lines, or every line of its view.</summary>
    public static IReadOnlyList<IndicatorDefinition> Candidates(LocalBudgetDatasetSpec spec) => spec.View == LocalBudgetView.Headline
        ? HeadlineIndicators(spec.Level)
        : [.. LocalBudgetLayouts.Lines.Where(l => Includes(spec.View, l)).Select(l => LineIndicator(l, spec.Level))];

    /// <summary>Whether a dataset of this view publishes a line (detail views; the headline view computes its own).</summary>
    public static bool Includes(LocalBudgetView view, BudgetLine line) => view switch
    {
        LocalBudgetView.Revenue => line.Group == BudgetGroup.Revenue,
        LocalBudgetView.Titles => line.Group == BudgetGroup.Title,
        LocalBudgetView.Chapters => line.Group == BudgetGroup.Chapter || line.Id == LocalBudgetLayouts.Expenditure.Id,
        LocalBudgetView.Old => line.Group != BudgetGroup.NotBudget,
        _ => false,
    };

    /// <summary>
    /// The values of one budget that are published for an edition: no NaN (text in the cell, a blank column) and no line the
    /// year's form marks "X" (not applicable) on every row, though sums and checks read that line as 0 (owner, 2026-12-14).
    /// </summary>
    public static IEnumerable<(string Indicator, double Value)> PublishedValuesOf(LocalBudgetView view, LocalBudgetEdition edition, IReadOnlyList<double> v) =>
        ValuesOf(view, edition.Layout, v).Where(x => !double.IsNaN(x.Value) && edition.NotApplicable?.Contains(x.Indicator) != true);

    /// <summary>The indicator a view publishes a total line under: the headline view has ids of its own.</summary>
    private static string IdOfTotal(LocalBudgetView view, string line) => view == LocalBudgetView.Headline ? $"local_budget_{line}" : line;

    /// <summary>The published values of one budget (a row, a subtotal or a sum) in a view: indicator id → lei.</summary>
    public static IEnumerable<(string Indicator, double Value)> ValuesOf(LocalBudgetView view, BudgetLayout layout, IReadOnlyList<double> v)
    {
        if (view != LocalBudgetView.Headline)
        {
            for (var c = 0; c < layout.Columns.Count; c++)
            {
                if (Includes(view, layout.Columns[c]))
                {
                    yield return (layout.Columns[c].Id, v[c]);
                }
            }

            yield break;
        }

        double At(string line) => layout.IndexOf(line) is var i and >= 0 ? v[i] : 0;
        yield return ("local_budget_revenue", At("revenue"));
        if (layout.Has("own_revenue"))
        {
            yield return ("local_budget_own_revenue", At("own_revenue"));
            yield return ("local_budget_own_revenue_excl_income_tax", At("own_revenue") - LocalBudgetLayouts.IncomeTaxLineIds.Sum(At));
        }

        yield return ("local_budget_expenditure", At("expenditure"));
        yield return ("local_budget_personnel_expenditure", At("personnel"));
        yield return ("local_budget_capital_expenditure", At("capital"));
        if (layout.Has("eu_projects"))
        {
            yield return ("local_budget_eu_projects_expenditure", At("eu_projects") + At("eu_projects_2014_2020"));
        }

        if (layout.Has("pnrr_grant_projects"))
        {
            yield return ("local_budget_pnrr_projects_expenditure", At("pnrr_grant_projects") + At("pnrr_loan_projects"));
        }
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var snapshot = await source.LoadAsync(context, ct);
        var editions = snapshot.Editions.Where(e => Includes(spec.View, e.Year)).OrderBy(e => e.Year, StringComparer.Ordinal).ToList();
        CopyIssues(snapshot, editions, context.Issues);
        if (editions.Count == 0)
        {
            throw new InvalidDataException($"{spec.Id}: no year of local budgets could be read (see the issues).");
        }

        var observations = new List<Observation>();
        foreach (var edition in editions)
        {
            context.RowsRead += edition.Uats.Count + edition.Councils.Count;
            observations.AddRange(Observations(edition, context.Geography, context.Issues));
        }

        var published = observations.Select(o => o.IndicatorId).ToHashSet(StringComparer.Ordinal);
        var indicators = Candidates(spec).Where(i => published.Contains(i.Id)).ToList();
        var sources = editions.Select(e => e.Source).DistinctBy(s => s.Id).ToList();
        var origins = sources.Select(s => Origin(s.Id)).ToList();
        var flagged = observations.Select(o => o.Flag).OfType<string>().ToHashSet(StringComparer.Ordinal);
        var breaks = Breaks.Select(b => b.Break).Where(b => flagged.Contains(b.Code)).ToList();
        foreach (var b in breaks)
        {
            context.Issues.Info("value.series_break", $"{observations.Count(o => o.Flag == b.Code)} values of {b.Year} carry the flag '{b.Code}' ({b.Label}).", spec.Id);
        }

        var draft = new DatasetDraft(
            spec.Id, spec.Title, spec.Description, spec.Category, spec.Tags,
            [.. sources.Select(s => s.Id), .. spec.Level == LocalBudgetLevel.Uat ? new[] { SirutaRegister.Source.Id } : []],
            TemporalResolution.Annual, "Annual (the Ministry's tables of 1999–2025)",
            indicators,
            [.. origins.Select(o => o.Url), .. editions.Select(e => e.Url)],
            editions.Max(e => e.RetrievedAt),
            origins.Select(o => snapshot.PackagesModified.GetValueOrDefault(o.Key)).Where(m => m is not null).Max(),
            Notes(editions),
            FlagLabels: breaks.Count == 0 ? null : breaks.ToDictionary(b => b.Code, b => b.Label, StringComparer.Ordinal),
            SeriesBreakFlags: breaks.Count == 0 ? null : [.. breaks.Select(b => b.Code)]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The observations of one year: per UAT with county and national sums, or per county council with the national total.
    /// A total smaller than its own lines is left out and reported (<see cref="LocalBudgetChecks.ImpossibleTotals"/>).
    /// </summary>
    public IReadOnlyList<Observation> Observations(LocalBudgetEdition edition, GeographyReference geography, IssueLog? issues = null)
    {
        var withheld = new SortedDictionary<string, List<string>>(StringComparer.Ordinal);
        var observations = Observations(edition, geography, withheld).ToList();
        foreach (var (total, places) in withheld)
        {
            issues?.Warning("value.total_withheld",
                $"{edition.Year}: {total} is printed smaller than the sum of its own lines for {places.Count} places; not published for them: {string.Join(", ", places)}.", Periods.Annual(int.Parse(edition.Year, CultureInfo.InvariantCulture)));
        }

        return observations;
    }

    private IEnumerable<Observation> Observations(LocalBudgetEdition edition, GeographyReference geography, SortedDictionary<string, List<string>> withheld)
    {
        // Amounts are whole bani at most (0.01 lei); sums and differences are rounded back to that, without float noise.
        IEnumerable<Observation> Of(string geo, IReadOnlyList<double> v)
        {
            var impossible = LocalBudgetChecks.ImpossibleTotals(edition.Layout, v).Select(line => IdOfTotal(spec.View, line)).ToHashSet(StringComparer.Ordinal);
            foreach (var (indicator, value) in PublishedValuesOf(spec.View, edition, v))
            {
                if (!impossible.Contains(indicator))
                {
                    yield return new Observation(indicator, geo, edition.Year, Math.Round(value, 2), _flags.GetValueOrDefault((indicator, edition.Year)));
                    continue;
                }

                if (!withheld.TryGetValue(indicator, out var places))
                {
                    withheld[indicator] = places = [];
                }

                places.Add($"{geography.Matcher.ById(geo)?.Name ?? geo} ({geo})");
            }
        }

        var n = edition.Layout.Columns.Count;
        if (spec.Level == LocalBudgetLevel.CountyCouncil)
        {
            foreach (var (county, values) in edition.Councils.OrderBy(c => c.Key, StringComparer.Ordinal))
            {
                foreach (var o in Of(county, values))
                {
                    yield return o;
                }
            }

            if (edition.NationalCouncils is { } national)
            {
                foreach (var o in Of(geography.CountryCode, national))
                {
                    yield return o;
                }
            }

            yield break;
        }

        foreach (var (uat, values) in edition.Uats.OrderBy(u => u.Key, StringComparer.Ordinal))
        {
            foreach (var o in Of(uat, values))
            {
                yield return o;
            }
        }

        foreach (var (county, values) in edition.Counties.OrderBy(c => c.Key, StringComparer.Ordinal))
        {
            foreach (var o in Of(county, values))
            {
                yield return o;
            }
        }

        if (edition.Counties.Count == geography.AtLevel(GeoLevels.Nuts3).Count())
        {
            foreach (var o in Of(geography.CountryCode, LocalBudgetSource.Sum(n, [.. edition.Counties.Values])))
            {
                yield return o;
            }
        }
    }

    /// <summary>
    /// The issues of the years published. The main dataset of each level (<see cref="LocalBudgetView.Headline"/>) carries
    /// every issue; the others carry the warnings of their years, so each dataset's status reflects its own data.
    /// </summary>
    private void CopyIssues(LocalBudgetSnapshot snapshot, IReadOnlyList<LocalBudgetEdition> editions, IssueLog log)
    {
        var all = spec.View == LocalBudgetView.Headline;
        var issues = snapshot.Issues
            .Concat(editions.SelectMany(e => e.CommonIssues.Concat(spec.Level == LocalBudgetLevel.Uat ? e.UatIssues : e.CouncilIssues)));
        foreach (var issue in issues.Where(i => all || i.Severity != IssueSeverity.Info))
        {
            switch (issue.Severity)
            {
                case IssueSeverity.Error:
                    log.Error(issue.Code, issue.Message, issue.Context);
                    break;
                case IssueSeverity.Warning:
                    log.Warning(issue.Code, issue.Message, issue.Context);
                    break;
                default:
                    log.Info(issue.Code, issue.Message, issue.Context);
                    break;
            }
        }

        if (!all)
        {
            log.Info("source.checks", $"The checks of the Ministry's workbooks (sheets, subtotals, matching) are reported in full with {headlineId}; warnings of the years published here are repeated.");
        }
    }

    private List<string> Notes(IReadOnlyList<LocalBudgetEdition> editions)
    {
        var notes = editions.Select(e => e.Source.Id == LocalBudgetSource.SiteSource.Id
            ? $"{e.Year}: file \"{e.ResourceName}\" on the Ministry's page {LocalBudgetSource.SitePage} ({e.Source.Licence.Name}), table layout {e.Layout.Name}."
            : $"{e.Year}: data.gov.ro resource \"{e.ResourceName}\" (package {Origin(e.Source.Id).Key}, {e.Source.Licence.Name}), table layout {e.Layout.Name}.").ToList();
        notes.Add("MDLPA (formerly MDRAP), \"Situația privind execuția veniturilor și cheltuielilor bugetelor locale pe unități administrativ-teritoriale\" (Annex 24; Annex 7 in 1999–2005): amounts executed (collected or paid) from 1 January to 31 December. Nominal amounts, not adjusted for inflation.");
        notes.Add("The Ministry publishes the tables for 1999–2014 (data.gov.ro package situatia-venituri-si-cheltuieli-uat-uri-1999-2014, OGL-ROU-1.0) and 2024 (package politici-fiscale-si-bugetare-locale, CC BY 4.0); 2015–2023 and 2025 are read from its own page \"Venituri și cheltuieli UAT\" (dpfbl.mdrap.ro), which states no licence (its 2014 file is byte-identical to the data.gov.ro one). The 2025 workbook has another form (the counties stacked one below the other in six sheets, three parts of the table per UAT and three per county); its 50 columns keep the 2024 table's numbers, budget codes and headings, so 2025 continues the same lines.");
        if (editions.Any(e => e.Scale != 1))
        {
            notes.Add("The 1999–2004 tables are in millions of old lei (ROL, \"în milioane lei cu o zecimală\"). Clar converts them to lei (RON) at the legal rate of 10,000 ROL = 1 RON (Law 348/2004 on the denomination of the national currency), i.e. × 100. From 2005 the tables are in lei (RON).");
        }

        notes.Add("Column meanings are the Ministry's headings, checked on every build for every sheet against the table layout of the year. A line keeps one indicator across years only under the budget classification in force since 2006 and with the same code and heading; the older classification's lines and the \"other …\" columns (whose content depends on which lines a table lists) have indicators of their own, named with their years. Older columns with no clear 2024 equivalent are not published as a 2024 line.");
        notes.Add("Every row and subtotal is checked: total revenue = the revenue lines that are not \"of which\" parts of own revenue (in 2023–2025 asset sales, code 39.02, are counted within own revenue), and total expenditure = the sum of the economic titles = the sum of the functional chapters. Differences are reported in the update report.");
        notes.Add("A total printed smaller than the sum of its own lines (by more than 1 %) cannot be right, so it is not published: that year has no value for it, and the update report lists the places. The lines themselves are published.");
        if (spec.View == LocalBudgetView.Headline)
        {
            notes.Add("Own revenue includes the shares of personal income tax passed to the budget (cote defalcate) and amounts allocated from them, as the Ministry reports it (Law 273/2006 art. 5(1)(a)). \"Own revenue without the income-tax shares\" is computed by Clar: own revenue minus the lines of budget chapter 04.02 the table lists within it (04.02.01 and 04.02.04; in 2024–2025 also 04.02.05, 04.02.06 and 04.02.07); in 2004–2005 minus 31.02.01 (income-tax shares), 31.02.03 (county council amounts for equalisation) and 32.02 (wage-tax shares), the lines those tables list \"din care\" (of which) within own revenue (checked on every row: own revenue = the sum of its \"of which\" lines in 2004).");
            notes.Add("The 1999–2003 tables count own revenue without the shares of wage and income tax (they are separate lines added to total revenue), so own revenue is published for 2004 on only; the 1999–2003 amount is in the 1999–2005 dataset. EU-funded projects have their own titles from 2009 and PNRR projects from 2022.");
        }

        if (spec is { Level: LocalBudgetLevel.Uat, View: LocalBudgetView.Headline })
        {
            notes.Add("\"Own revenue without the income-tax shares\" is not comparable between 2019–2022 and the years around them. In 2019–2022 the line of the county council's fund for communes and towns (04.02.05) is almost empty (2019: 89 places have an amount; 2022: none), and in 2023 it holds money for nearly every place, while the amount without the income-tax shares falls. The fund was most likely counted with the other own revenue in those years; the tables do not say so. The values are published as computed, and 2019 and 2023 are marked as breaks in the series.");
        }

        bool Publishes(string year, params string[] lines) => editions.Any(e => e.Year == year) && IndicatorIds.Intersect(lines, StringComparer.Ordinal).Any();
        if (spec.Level == LocalBudgetLevel.Uat && Publishes("2018", "education", "revenue", "expenditure", "local_budget_revenue"))
        {
            notes.Add("Amounts of 2018 and later are not comparable with earlier ones for education, personnel, the VAT line for decentralised spending (11.02.02), total revenue and total expenditure. From 2017 to 2018 the municipalities' education spending falls from 15.7 to 4.0 billion lei, personnel from 20.3 to 10.4 and the VAT line from 17.1 to 5.0. The Ministry's tables print it so and do not say why; Clar has not found a source for the reason. 2018 is marked as a break in the series.");
        }

        if (spec.Level == LocalBudgetLevel.CountyCouncil && Publishes("2018", "education"))
        {
            notes.Add("The county councils' education spending falls from 1.1 billion lei in 2017 to 0.4 in 2018. The Ministry's tables print it so and do not say why; 2018 is marked as a break in the series.");
        }

        if (spec.Level == LocalBudgetLevel.Uat && Publishes("2019", "vat_local_decentralised"))
        {
            notes.Add("The VAT line for decentralised spending (11.02.02) is also unusually low in 2019: 5.0 billion lei in 2018, 1.6 in 2019 and 5.1 in 2020 (municipalities), while the VAT line for equalising budgets (11.02.06) goes from 5.1 to 10.4 and 9.3. The Ministry's tables do not say why; 2019 is not marked as a break, so read it with care.");
        }

        if (spec.Level == LocalBudgetLevel.Uat && Publishes("2022", "own_revenue", "local_budget_own_revenue"))
        {
            notes.Add("In 2022 the Ministry's table repeats the own revenue and the two income-tax lines (04.02.01 and 04.02.04) of four towns of Dolj (Bechet, Dăbuleni, Filiași and Segarcea) on the rows of the county's 104 communes, and adds up their total revenue from them. These amounts are not the communes' own, so own revenue, its income-tax lines and total revenue of 2022 are not published for the 104 communes, for Dolj and for the country. Spending is not touched.");
        }

        if (Publishes("2025", "own_revenue", "local_budget_own_revenue"))
        {
            notes.Add("Own revenue of 2025 is not comparable with earlier years. The money for equalising budgets is on two lines: one from income tax (04.02.04), which counts as own revenue, and one from VAT (11.02.06), which does not. In 2025 the first grows and the second falls to a fraction (municipalities: from 9.4 to 2.3 billion lei), so own revenue rises also because of this split. 2025 is marked as a break in the series of own revenue and of the VAT line; own revenue without the income-tax shares is not touched by it.");
        }

        if (Publishes("2024", "capital", "local_budget_capital_expenditure"))
        {
            notes.Add("Capital expenditure (title 70) of 2024 and later should not be compared alone with earlier years: in 2024 it rises sharply (municipalities: from 14.2 to 27.3 billion lei), while the title of EU projects of 2014–2020 (title 58) falls to about a tenth. Part of the rise may be the same projects moved from one title to the other; the tables do not say how much. For investment over time, add the titles of EU and PNRR projects (56, 58, 60 and 61).");
        }

        if (spec.Level == LocalBudgetLevel.Uat)
        {
            notes.Add("UATs are matched by the SIRUTA code where the sheet gives one (2015–2024; most sheets of 2014), otherwise by name within the county, to today's UATs (2025 gives the town hall's fiscal code instead of the SIRUTA code, so 2025 is matched by name). Values of a year describe the UAT as it was then: a commune that later gave territory to a new commune covers that territory in earlier years, and UATs founded later have no value before they existed.");
            notes.Add("Bucharest is one UAT here: its value is the sum of the general city budget (Municipiul București) and the six sector budgets, the total of the Ministry's Bucharest sheet.");
            notes.Add("County values are the Ministry's subtotals of each county's municipalities, towns and communes (sections B+C+D, checked against the rows), so they include rows that match no UAT of today (reported); the national value is the sum of the 42 counties. County councils' budgets (section A) are in the county council datasets. Transfers between budgets (e.g. from a county council or the Bucharest general budget to a sector) are counted by both the giver and the receiver.");
        }
        else
        {
            notes.Add("Each county's value is its county council's own budget (section A of the county sheet). Bucharest has no county council (in 2000–2006 its section A holds the general city budget, which is in the UAT dataset).");
            notes.Add("The national value is computed by Clar: the sum of the 41 county councils, line by line, published only for a year and line in which every county council has a value (otherwise none, reported in the update report). It is checked against the Ministry's \"total CJ\" row: they are equal in 1999 and 2010–2024 (the 2025 workbook has no national rows); in 2000–2007 and 2009 the Ministry's row also holds the general budget of the Municipality of Bucharest, which is not a county council, and in 2008 it differs from the county sheets of Maramureș and Olt (both reported).");
        }

        notes.Add("Empty cells are read as 0 lei; each row's totals equal the sum of its parts with that reading.");
        return notes;
    }

    /// <summary>Where a source's years come from: its data.gov.ro package, or the Ministry's page (key and URL).</summary>
    private static (string Key, string Url) Origin(string sourceId)
    {
        if (sourceId == LocalBudgetSource.SiteSource.Id)
        {
            return (LocalBudgetSource.SitePage, LocalBudgetSource.SitePage);
        }

        var package = sourceId == SourceRegistry.MdlpaLocalBudgetsOgl.Id ? LocalBudgetSource.ArchivePackage : LocalBudgetSource.CurrentPackage;
        return (package, LocalBudgetSource.PackageUrl(package));
    }

    /// <summary>
    /// Levels Locatrix computes as sums: for UATs the county and national values; for county councils the national value
    /// (the sum of the 41 county councils), so the catalog labels it as computed by Locatrix.
    /// </summary>
    private static IReadOnlyList<string> DerivedOf(LocalBudgetLevel level) => level == LocalBudgetLevel.Uat ? Derived : [GeoLevels.Country];

    /// <summary>
    /// A row name without the Ministry's institutional prefixes and list numbers: "CONSILIUL LOCAL AL MUNICIPIULUI BOTOSANI"
    /// → "BOTOSANI", "PRIMARIA BAIA MARE" → "BAIA MARE", "U. A. T. COMUNA GURA VAII" → "GURA VAII", "C.L. AGAS" → "AGAS",
    /// "1. CAMIN" → "CAMIN", "CALAFAT (MUNICIPIU)" → "CALAFAT". Letters of the legacy Romanian fonts some 1999–2005 workbooks
    /// were typed in ("º" for "ș", "Þ" for "ț", "Ã" for "ă") are read as the Romanian letters.
    /// </summary>
    public static string CleanName(string name)
    {
        var fixedFont = name.Replace('º', 'ș').Replace('ª', 'Ș').Replace('þ', 'ț').Replace('Þ', 'Ț').Replace('ã', 'ă').Replace('Ã', 'Ă');
        var key = NameNormalizer.Key(ListNumber().Replace(fixedFont, ""));
        var cleaned = InstitutionSuffix().Replace(InstitutionPrefix().Replace(key, ""), "").Trim();
        return cleaned.Length > 0 ? cleaned : key;
    }

    [GeneratedRegex(@"^\s*\d+\s*\.\s*(?=\D)")]
    private static partial Regex ListNumber();

    [GeneratedRegex(@"\s+(MUNICIPIU|ORAS)$")]
    private static partial Regex InstitutionSuffix();

    // "IORAS" is how Dâmbovița 2001–2002 label their towns; "MUNICIPIULUI MANGALIA" is Constanța 2025's.
    [GeneratedRegex(@"^((CONSILIUL (LOCAL|MUNICIPAL)( AL)?( (MUNICIPIULUI|ORASULUI|COMUNEI))?|PRIMARIA( (MUNICIPIULUI|ORASULUI|COMUNEI))?|U ?A ?T( A COMUNEI)?|C ?L|COMUNA|ORASUL|ORAS|IORAS|ORS|OR|MUNICIPIULUI|MUNICIPIUL|MUNICIPIU|MUN)\s+)+")]
    private static partial Regex InstitutionPrefix();
}
