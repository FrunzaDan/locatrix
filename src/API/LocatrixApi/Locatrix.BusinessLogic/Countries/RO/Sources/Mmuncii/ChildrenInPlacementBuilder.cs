using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmuncii;

/// <summary>
/// Children in placement for whom the state pays the monthly allowance, per county and year since 2014
/// (<see cref="LabourBulletin"/>). The child protection authority's own counts (ANPDCA) are on a site that refuses automated
/// requests. The table splits the children by disability: read only to check the total, never published.
/// </summary>
public sealed partial class ChildrenInPlacementBuilder : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public static readonly IndicatorDefinition Children = new("children_placement_allowance", "Children in placement who receive the state allowance",
        "Children who cannot stay with their parents and grow up in placement, for whom the state pays a monthly allowance: the average number per month in the year. It counts the children the authorities have in their records and pay for, not every child who needs help. More or fewer children does not say that a county is better or worse.",
        "persons", Aggregation.Sum, 0, []);

    public string DatasetId => "ro-children-in-placement-county";

    public IReadOnlyCollection<string> IndicatorIds => [Children.Id];

    public DatasetChecks Checks => new(DatasetId,
        [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [Children.Id], 25, IssueSeverity.Warning)],
        [new RangeCheck([Children.Id], 1, 5000, [GeoLevels.Nuts3], IssueSeverity.Warning)],
        [new CoverageCheck(GeoLevels.Nuts3, 42, [Children.Id], null, IssueSeverity.Warning)],
        [new RepeatedPeriodCheck(GeoLevels.Nuts3, [Children.Id], 10, IssueSeverity.Warning)],
        new Dictionary<string, int>(StringComparer.Ordinal) { [Children.Id] = 0 },
        [new StepCheck(GeoLevels.Nuts3, 1.5, [Children.Id], null, IssueSeverity.Warning)]);

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var years = await LabourBulletin.LoadAsync(context, ct);
        var observations = years.SelectMany(y => Read(y, context)).ToList();
        if (observations.Count == 0)
        {
            throw new InvalidDataException("No edition of the bulletin has the table of children in placement.");
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Children in placement who receive the state allowance, per county (Ministry of Labour)",
            "How many children who cannot stay with their parents grow up in placement with an allowance from the state, by county, as a monthly average for each year since 2014, from the Ministry of Labour's statistical bulletin.",
            Categories.Society, ["children", "child protection", "placement", "county"],
            [SourceRegistry.MmunciiBulletin.Id], TemporalResolution.Annual, "Yearly, about four months after the end of the year",
            [Children], [.. years.Select(y => y.Url)], years.Max(y => y.RetrievedAt), string.Create(CultureInfo.InvariantCulture, $"{years[^1].Year}-12-31"),
            [
                "A child is in placement when a court or the county's child protection commission entrusts the child to relatives, to another family, to a foster carer or to a residential service (Law 272/2004). The allowance is money for raising the child.",
                "These are not all the children in the care of the state: only those the allowance is paid for.",
                "The numbers depend on what each county's authorities record, decide and pay. A higher number can mean that more children are helped.",
                "For 2022 the bulletin's own figures do not add up for many counties and for the country: the total is not the children with a disability plus those without. Those values are left out and listed in the update report.",
                "The bulletin also splits the children by disability. Clar uses that split only to check the total and does not publish it.",
                "Clar has no open source for children whose parents work abroad: the national child protection authority's site does not let programs read it.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>One year's values; a row whose total is not the sum of its two parts is withheld and reported. Public for tests.</summary>
    public static List<Observation> Read(BulletinYear edition, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(edition);
        ArgumentNullException.ThrowIfNull(context);
        var period = edition.Year.ToString(CultureInfo.InvariantCulture);
        if (LabourBulletin.Table(edition, Title()) is not { } table)
        {
            context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"{period}: the bulletin has no table of children in placement; no values.", period);
            return [];
        }

        var result = new List<Observation>();
        var wrong = new List<string>();
        foreach (var (geo, values) in LabourBulletin.Rows(table, period, context))
        {
            if (values is [{ } total, { } without, { } with, ..] && Math.Abs(total - without - with) <= 1)
            {
                result.Add(new Observation(Children.Id, geo, period, total));
            }
            else
            {
                wrong.Add(context.Geography.Matcher.ById(geo)?.Name ?? geo);
            }
        }

        if (wrong.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{period}: in {wrong.Count} rows the total number of children is not the sum of its two parts; those totals are withheld: {string.Join(", ", wrong)}.", period);
        }

        CountySeries.CheckNationalTotal(result, Children.Id, context.Geography.CountryCode, period, context.Issues);
        return result;
    }

    [GeneratedRegex(@"^\d+ ALOCATIA LUNARA .*COPII AFLATI IN PLASAMENT", RegexOptions.CultureInvariant)]
    private static partial Regex Title();
}
