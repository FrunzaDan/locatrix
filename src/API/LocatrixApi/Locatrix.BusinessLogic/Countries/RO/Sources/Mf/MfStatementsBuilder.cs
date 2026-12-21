using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>
/// Firms' annual financial statements per UAT, county and the country, 2008–2025 (ADR-0077): the number of filers, the
/// number with a net loss and the sum of every line MF publishes (owner: "every column"), from the economic operators'
/// files (<see cref="MfStatementFiles"/>), placed by CUI at today's ANAF seat (<see cref="AnafSeats"/>). Lei at current
/// prices, nominal; no <c>MoneyBasis</c> (its bases describe public money). Lower is better for debts and losses (ADR-0097); ranked.
/// </summary>
public sealed class MfStatementsBuilder(IComputeCache? cache = null) : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public const string Id = "ro-mf-statements";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IReadOnlyList<IndicatorDefinition> Indicators =
    [
        new(MfTexts.Filers.Id, MfTexts.Filers.Name, MfTexts.Filers.Description, "filers", Aggregation.Sum, 0, CountyAndCountry),
        new(MfTexts.LossFilers.Id, MfTexts.LossFilers.Name, MfTexts.LossFilers.Description, "filers", Aggregation.Sum, 0, CountyAndCountry, Direction: IndicatorDirection.LowerIsBetter),
        .. Enum.GetValues<MfMeasure>().Select(measure => (Measure: measure, Text: MfTexts.Measures[measure])).Select(m =>
            new IndicatorDefinition(m.Text.Id, m.Text.Name, m.Text.Description, m.Text.Unit, Aggregation.Sum, 0, CountyAndCountry,
                Direction: m.Measure is MfMeasure.Debts or MfMeasure.GrossLoss or MfMeasure.NetLoss ? IndicatorDirection.LowerIsBetter : null)),
    ];

    public string DatasetId => Id;

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public DatasetChecks Checks
    {
        get
        {
            var counts = new[] { MfTexts.Filers.Id, MfTexts.LossFilers.Id, MfTexts.Measures[MfMeasure.Employees].Id };
            var all = Indicators.Select(i => i.Id).ToList();
            return new DatasetChecks(
                Id,
                [],
                [new RangeCheck(counts, 0, null, null, IssueSeverity.Error)],
                [
                    new CoverageCheck(GeoLevels.Lau, 3000, [MfTexts.Filers.Id], null, IssueSeverity.Error),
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
        var input = await MfStatementsSource.LoadAsync(context, cache, Id, ct);
        var observations = new List<Observation>();
        var uats = MfReductionUats(context);
        foreach (var year in input.Reduction.Years)
        {
            foreach (var line in year.Report)
            {
                context.Issues.Info("mf.year", line, year.Year.ToString(CultureInfo.InvariantCulture));
            }

            context.RowsRead += (int)Math.Min(int.MaxValue - context.RowsRead, year.Filers);
            observations.AddRange(Observe(year, uats));
        }

        var draft = new DatasetDraft(
            Id,
            "Firms' annual financial statements per place (Ministry of Finance)",
            "Number of firms filing annual financial statements and the sum of every line of their statements (assets, debts, equity, turnover, revenue, expenses, profit and loss, average employees) per municipality (UAT), county and the country, 2008–2025, by the firm's seat. Counts and sums only.",
            Categories.Economy, ["economy", "firms", "financial statements", "turnover", "employees", "uat"],
            [MfModule.StatementsSourceId, MfModule.StatementsOglSourceId, MfModule.AnafSourceId], TemporalResolution.Annual,
            "Yearly (MF publishes a year's statements about six months after it ends, and updates them a year later)",
            Indicators, input.Urls, input.RetrievedAt, input.Updated, MfNotes.Statements);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>Every UAT id of the geography.</summary>
    internal static IReadOnlyList<string> MfReductionUats(BuildContext context) =>
        [.. MfReduction.Uats(context.Geography).Select(u => u.Id)];

    /// <summary>One year's observations: every UAT (0 when no filer is seated there), every county with filers and the country. Public for tests.</summary>
    public static IEnumerable<Observation> Observe(MfYear year, IReadOnlyList<string> uats)
    {
        ArgumentNullException.ThrowIfNull(year);
        ArgumentNullException.ThrowIfNull(uats);
        var period = year.Year.ToString(CultureInfo.InvariantCulture);
        var ids = new List<(string Id, int Slot)> { (MfTexts.Filers.Id, 0), (MfTexts.LossFilers.Id, 1) };
        ids.AddRange(year.Measures.Select(m => (MfTexts.Measures[m].Id, MfYear.Slots + (int)m)));
        var places = uats.Concat(year.Places.Keys).Distinct(StringComparer.Ordinal);
        foreach (var place in places)
        {
            var values = year.Places.GetValueOrDefault(place);
            foreach (var (id, slot) in ids)
            {
                yield return new Observation(id, place, period, values?[slot] ?? 0);
            }
        }
    }
}
