using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpis;

/// <summary>
/// Minimum guaranteed income (venitul minim garantat, VMG) per county and month, from ANPIS's monthly reports on
/// data.gov.ro (<see cref="VmgSeries"/>): every column of every month that has it. Fewer beneficiaries is better
/// (ADR-0097); the sums of money have no direction.
/// </summary>
public sealed class AnpisVmgMonthlyBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Id = "ro-minimum-income-monthly";

    public static readonly IndicatorDefinition Paid = new(
        VmgSeries.MonthlyId(VmgColumn.Paid), "Minimum income beneficiaries paid",
        "Families and single persons paid the minimum guaranteed income (ajutor social) as that month's entitlement (ANPIS: \"Beneficiari plătiţi\").",
        "families and single persons", Aggregation.Sum, 0, [GeoLevels.Country], Direction: IndicatorDirection.LowerIsBetter);

    public static readonly IndicatorDefinition Suspended = new(
        VmgSeries.MonthlyId(VmgColumn.Suspended), "Minimum income beneficiaries suspended",
        "Beneficiaries of the minimum guaranteed income whose entitlement was suspended at the end of the month (ANPIS: \"Beneficiari suspendaţi la sfârşit de lună\"); ANPIS gives this column until November 2021.",
        "families and single persons", Aggregation.Sum, 0, [GeoLevels.Country], Direction: IndicatorDirection.LowerIsBetter);

    public static readonly IndicatorDefinition Amount = new(
        VmgSeries.MonthlyId(VmgColumn.AmountPaid), "Minimum income paid",
        "Lei paid for the month's own entitlements to minimum guaranteed income (ANPIS: \"Suma totală plătită drepturi curente\"), current prices.",
        "lei", Aggregation.Sum, 0, [GeoLevels.Country], MoneyBasis: IndicatorMoneyBasis.Paid);

    public static readonly IndicatorDefinition Average = new(
        VmgSeries.MonthlyId(VmgColumn.AverageAmount), "Average minimum income paid per beneficiary",
        "Lei paid per beneficiary for the month's own entitlements (ANPIS: \"Suma medie plătită drepturi curente\"), current prices, as ANPIS gives it; only in the months whose file names the column (January 2018 and from December 2021).",
        "lei", Aggregation.None, 2, [], MoneyBasis: IndicatorMoneyBasis.Paid);

    public static readonly IndicatorDefinition Other = new(
        VmgSeries.MonthlyId(VmgColumn.OtherPayments), "Other minimum income payments",
        "Other payments of minimum guaranteed income in the month, besides the month's own entitlements (ANPIS: \"Alte plăţi\"), current prices; negative where corrections exceed payments. ANPIS gives this column in 2018 and 2019.",
        "lei", Aggregation.Sum, 0, [GeoLevels.Country], MoneyBasis: IndicatorMoneyBasis.Paid);

    public string DatasetId => Id;

    private static IReadOnlyList<IndicatorDefinition> All => [Paid, Suspended, Amount, Average, Other];

    public IReadOnlyCollection<string> IndicatorIds => [.. All.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var months = await VmgSeries.LoadAsync(context, context.Issues, ct);
        if (months.Months.Count == 0)
        {
            throw new InvalidDataException($"No month read from data.gov.ro package '{VmgSeries.Package}'.");
        }

        foreach (var (column, present) in months.Columns.Where(c => c.Value.Count < months.Months.Count))
        {
            context.Issues.Info("source.column_absent",
                $"{column} is in {present.Count} of {months.Months.Count} months' files ({AnpisTexts.MonthRanges(present)}); the other months have no value for it.");
        }

        var published = months.Observations.Select(o => o.IndicatorId).ToHashSet(StringComparer.Ordinal);
        var draft = new DatasetDraft(
            Id, "Minimum guaranteed income by county, monthly",
            "Beneficiaries of the minimum guaranteed income (ajutor social, Law 416/2001) and the amounts paid, per county and month, from the National Agency for Payments and Social Inspection (ANPIS) monthly reports, 2018–2023.",
            Categories.Society, ["social assistance", "minimum income", "monthly", "county"],
            [VmgSeries.SourceId], TemporalResolution.Monthly, "Monthly, as ANPIS publishes them on data.gov.ro",
            [.. All.Where(i => published.Contains(i.Id))],
            months.Urls, months.RetrievedAt, months.SourceUpdatedAt,
            AnpisTexts.Notes);
        return new DatasetBuildOutput(draft, months.Observations);
    }
}
