using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpis;

/// <summary>
/// Minimum guaranteed income per county and year, from the same monthly files as <see cref="AnpisVmgMonthlyBuilder"/>:
/// beneficiaries as the mean of the 12 months, money as the sum of the 12 months. Only years with all 12 months read are
/// published, and a value only where the place has all 12 (plan wave 20b, assumed at the recommendation).
/// </summary>
public sealed class AnpisVmgYearlyBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Id = "ro-minimum-income-county";

    public static readonly IndicatorDefinition Paid = new(
        "vmg_beneficiaries_paid_mean", "Minimum income beneficiaries paid, monthly average",
        "Families and single persons paid the minimum guaranteed income (ajutor social), average of the year's 12 monthly counts (ANPIS: \"Beneficiari plătiţi\").",
        "families and single persons", Aggregation.Sum, 0, [GeoLevels.Country], "the 12 monthly counts of the year added up ÷ 12", Direction: IndicatorDirection.LowerIsBetter);

    public static readonly IndicatorDefinition Suspended = new(
        "vmg_beneficiaries_suspended_mean", "Minimum income beneficiaries suspended, monthly average",
        "Beneficiaries whose entitlement to the minimum guaranteed income was suspended at the end of the month, average of the year's 12 months (ANPIS: \"Beneficiari suspendaţi la sfârşit de lună\"; given until November 2021).",
        "families and single persons", Aggregation.Sum, 0, [GeoLevels.Country], "the 12 monthly counts of the year added up ÷ 12", Direction: IndicatorDirection.LowerIsBetter);

    public static readonly IndicatorDefinition Amount = new(
        "vmg_amount_paid_year", "Minimum income paid in the year",
        "Lei paid in the year for each month's own entitlements to minimum guaranteed income, the sum of the 12 months (ANPIS: \"Suma totală plătită drepturi curente\"), current prices.",
        "lei", Aggregation.Sum, 0, [GeoLevels.Country], "the 12 monthly amounts of the year added up", MoneyBasis: IndicatorMoneyBasis.Paid);

    public static readonly IndicatorDefinition Other = new(
        "vmg_other_payments_year", "Other minimum income payments in the year",
        "Other payments of minimum guaranteed income besides each month's own entitlements, the sum of the year's 12 months (ANPIS: \"Alte plăţi\"), current prices; ANPIS gives this column in 2018 and 2019.",
        "lei", Aggregation.Sum, 0, [GeoLevels.Country], "the 12 monthly amounts of the year added up", MoneyBasis: IndicatorMoneyBasis.Paid);

    public string DatasetId => Id;

    private static IReadOnlyList<(VmgColumn Column, IndicatorDefinition Indicator, bool Mean)> Yearly =>
    [
        (VmgColumn.Paid, Paid, true),
        (VmgColumn.Suspended, Suspended, true),
        (VmgColumn.AmountPaid, Amount, false),
        (VmgColumn.OtherPayments, Other, false),
    ];

    public IReadOnlyCollection<string> IndicatorIds => [.. Yearly.Select(y => y.Indicator.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        // The monthly files' own problems are reported by the monthly dataset's step; here only what the years lose.
        var sourceIssues = new IssueLog();
        var months = await VmgSeries.LoadAsync(context, sourceIssues, ct);
        var source = sourceIssues.Issues.Count(i => i.Severity != IssueSeverity.Info);
        if (source > 0)
        {
            context.Issues.Info("source.problems_elsewhere",
                $"{source} problems of the monthly files are reported with {AnpisVmgMonthlyBuilder.Id}; the years below lose those months.");
        }

        var observations = Years(months.Observations, months.Months, Yearly.Select(y => (VmgSeries.MonthlyId(y.Column), y.Indicator.Id, y.Mean)).ToList(), context.Issues);
        if (observations.Count == 0)
        {
            throw new InvalidDataException("No year has all 12 months read.");
        }

        var published = observations.Select(o => o.IndicatorId).ToHashSet(StringComparer.Ordinal);
        var draft = new DatasetDraft(
            Id, "Minimum guaranteed income by county",
            "Beneficiaries of the minimum guaranteed income (ajutor social, Law 416/2001), as the year's monthly average, and the amounts paid in the year, per county, from the National Agency for Payments and Social Inspection (ANPIS) monthly reports, for the years 2018–2023 with all 12 months.",
            Categories.Society, ["social assistance", "minimum income", "county"],
            [VmgSeries.SourceId], TemporalResolution.Annual, "Annual",
            [.. Yearly.Select(y => y.Indicator).Where(i => published.Contains(i.Id))],
            months.Urls, months.RetrievedAt, months.SourceUpdatedAt,
            [
                .. AnpisTexts.Notes,
                "A year is published only when all 12 of its monthly files were read, and a place's value only when it has all 12 months: beneficiaries are the mean of the 12 monthly counts, money the sum of the 12 months.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Yearly values from monthly ones: for each (monthly id, yearly id, mean?) the mean or the sum of a place's 12
    /// months, only in years with all 12 <paramref name="months"/> read and for places with all 12 values. Public for tests.
    /// </summary>
    public static List<Observation> Years(
        IReadOnlyList<Observation> monthly, IReadOnlySet<string> months, IReadOnlyList<(string Monthly, string Yearly, bool Mean)> indicators, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(monthly);
        ArgumentNullException.ThrowIfNull(months);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(issues);
        var result = new List<Observation>();
        foreach (var year in months.Select(m => m[..4]).Distinct().Order(StringComparer.Ordinal))
        {
            var missing = Enumerable.Range(1, 12).Select(m => $"{year}-{m:D2}").Where(m => !months.Contains(m)).ToList();
            if (missing.Count > 0)
            {
                issues.Info(IssueCodes.SourceMissingPeriod, $"{year} is not published: month(s) {string.Join(", ", missing)} not read.", year);
                continue;
            }

            foreach (var (monthlyId, yearlyId, mean) in indicators)
            {
                var places = monthly.Where(o => o.IndicatorId == monthlyId && o.Period.StartsWith(year + "-", StringComparison.Ordinal))
                    .GroupBy(o => o.GeoId, StringComparer.Ordinal).ToList();
                var partial = places.Count(g => g.Count() != 12);
                if (partial > 0)
                {
                    issues.Info(IssueCodes.SourceMissingPeriod, $"{yearlyId} {year}: {partial} places have fewer than 12 months; no value for them.", year);
                }

                result.AddRange(places.Where(g => g.Count() == 12).Select(g =>
                    new Observation(yearlyId, g.Key, Periods.Annual(int.Parse(year, System.Globalization.CultureInfo.InvariantCulture)),
                        mean ? Math.Round(g.Sum(o => o.Value) / 12, 2) : g.Sum(o => o.Value))));
            }
        }

        return result;
    }
}
