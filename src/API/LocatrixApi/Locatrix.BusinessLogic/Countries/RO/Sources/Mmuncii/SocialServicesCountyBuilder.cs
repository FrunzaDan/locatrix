using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmuncii;

/// <summary>
/// Licensed social services per county at the end of each year since 2017, and by the people they help, from the Ministry of
/// Labour's bulletin (<see cref="LabourBulletin"/>): newer than the lists per place (<see cref="SocialServicesBuilder"/>).
/// </summary>
public sealed partial class SocialServicesCountyBuilder : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    private const string Total = "licensed_social_services";
    private const string Other = "licensed_social_services_other";

    /// <summary>The groups by the English words of the table's headings (the Romanian ones have misprints); its other columns are added up as <see cref="Other"/>.</summary>
    private static readonly (string[] Heading, string Indicator)[] Groups =
    [
        (["CHILDREN AND FAMILIES"], "licensed_social_services_children"),
        (["ELDERLY", "OLDER PERSONS"], "licensed_social_services_older"),
        (["PERSONS WITH DISABILITIES", "ADULTS WITH DISABILITIES"], "licensed_social_services_disability"),
    ];

    public static readonly IReadOnlyList<IndicatorDefinition> Indicators =
    [
        new(Total, "Licensed social services at the end of the year",
            "Social services with a licence that worked on 31 December: homes, day centres, home care, meals and other help for people who need it, public or private, as the Ministry of Labour counts them.",
            "services", Aggregation.Sum, 0, []),
        Group("children", "Services for children and families at the end of the year", "Licensed services for children and for families with children that worked on 31 December."),
        Group("older", "Services for older people at the end of the year", "Licensed homes, day centres and home care services for older people that worked on 31 December."),
        Group("disability", "Services for adults with disabilities at the end of the year", "Licensed homes, day centres and services in the community for adults with disabilities that worked on 31 December."),
        Group("other", "Services for other people in need at the end of the year", "All other licensed services that worked on 31 December: for people without a home, victims of violence, people with an addiction, young people in difficulty and others in need."),
    ];

    public string DatasetId => "ro-social-services-county";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public DatasetChecks Checks => new(DatasetId,
        [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. IndicatorIds], null, IssueSeverity.Warning)],
        [new RangeCheck([.. IndicatorIds], 0, null, null, IssueSeverity.Error)],
        [new CoverageCheck(GeoLevels.Nuts3, 42, [Total], null, IssueSeverity.Warning)],
        [new RepeatedPeriodCheck(GeoLevels.Nuts3, [Total], 10, IssueSeverity.Warning)],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal),
        [new StepCheck(GeoLevels.Nuts3, 1.6, [Total], null, IssueSeverity.Warning)]);

    private static IndicatorDefinition Group(string id, string name, string description) =>
        new IndicatorDefinition($"{Total}_{id}", name, description, "services", Aggregation.Sum, 0, []) with { PartOf = Total };

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var years = (await LabourBulletin.LoadAsync(context, ct)).Where(y => y.Year >= 2018).ToList();
        var observations = years.SelectMany(y => Read(y, y.Year == 2018, context)).ToList();
        if (observations.Count == 0)
        {
            throw new InvalidDataException("No edition of the bulletin has the table of licensed social services.");
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Licensed social services per county, year by year (Ministry of Labour)",
            "How many licensed social services each county has at the end of every year since 2017, and whom they help, from the Ministry of Labour's statistical bulletin.",
            Categories.Society, ["social services", "older people", "disability", "children", "county"],
            [SourceRegistry.MmunciiBulletin.Id], TemporalResolution.Annual, "Yearly, about four months after the end of the year",
            Indicators, [.. years.Select(y => y.Url)], years.Max(y => y.RetrievedAt), string.Create(CultureInfo.InvariantCulture, $"{years[^1].Year}-12-31"),
            [
                "Values are of 31 December of each year. The numbers per municipality are in the dataset \"Licensed social services per municipality (Ministry of Labour)\", from lists of January and December 2023; the days and the way of counting differ a little.",
                "The split by the people helped is published only in the bulletins of 2018 to 2021, 2024 and 2025.",
                "In Romania a social service may work only with a licence (Law 197/2012). A service that works without one is not counted.",
                "Neither more nor fewer services is better: places differ in how many people need help.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// One edition's values: the total of its year (and of the year before, which only the first edition is asked for) and the
    /// groups, withheld for a county whose groups do not add up to its total. Public for tests.
    /// </summary>
    public static List<Observation> Read(BulletinYear edition, bool withPrevious, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(edition);
        ArgumentNullException.ThrowIfNull(context);
        var period = edition.Year.ToString(CultureInfo.InvariantCulture);
        var result = new List<Observation>();
        if (LabourBulletin.Table(edition, TotalsTitle()) is { } totals)
        {
            foreach (var (geo, values) in LabourBulletin.Rows(totals, period, context))
            {
                if (withPrevious && values[0] is { } before)
                {
                    result.Add(new Observation(Total, geo, (edition.Year - 1).ToString(CultureInfo.InvariantCulture), before));
                }

                if (values.ElementAtOrDefault(1) is { } now)
                {
                    result.Add(new Observation(Total, geo, period, now));
                }
            }

            CountySeries.CheckNationalTotal(result, Total, context.Geography.CountryCode, period, context.Issues);
        }
        else
        {
            context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"{period}: the bulletin has no table of licensed social services; no values.", period);
        }

        if (LabourBulletin.Table(edition, GroupsTitle()) is not { Count: > 2 } groups)
        {
            context.Issues.Info(IssueCodes.SourceMissingPeriod, $"{period}: the bulletin does not split the services by the people they help.", period);
            return result;
        }

        var headings = groups[1].Skip(2).Select(NameNormalizer.Key).ToList();
        var columns = Groups.Select(g => (g.Indicator, Column: headings.FindIndex(h => g.Heading.Any(w => h.Contains(w, StringComparison.Ordinal))))).ToList();
        if (columns.Any(c => c.Column < 0))
        {
            throw new InvalidDataException($"The bulletin of {period} does not name the groups of social services as before.");
        }

        var wrong = new List<string>();
        foreach (var (geo, values) in LabourBulletin.Rows(groups, period, context))
        {
            var parts = values.Skip(1).Take(headings.Count(h => h.Length > 0)).Select(v => v ?? 0).ToList();
            if (result.FirstOrDefault(o => o.GeoId == geo && o.Period == period)?.Value != parts.Sum())
            {
                wrong.Add(context.Geography.Matcher.ById(geo)?.Name ?? geo);
                continue;
            }

            result.AddRange(columns.Select(c => new Observation(c.Indicator, geo, period, parts[c.Column])));
            result.Add(new Observation(Other, geo, period, parts.Sum() - columns.Sum(c => parts[c.Column])));
        }

        if (wrong.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{period}: the groups do not add up to the total of {string.Join(", ", wrong)}; their groups are withheld.", period);
        }

        return result;
    }

    [GeneratedRegex(@"^\d+ NUMARUL SERVICIILOR SOCIALE LICENTIATE.*SI EVOLUTIA", RegexOptions.CultureInvariant)]
    private static partial Regex TotalsTitle();

    [GeneratedRegex(@"^\d+[A-Z]? NUMARUL DE SERVICII SOCIALE LICENTIATE.*(GRUPURI VULNERABILE|CATEGORIILE DE BENEFICIARI NUMBER)", RegexOptions.CultureInvariant)]
    private static partial Regex GroupsTitle();
}
