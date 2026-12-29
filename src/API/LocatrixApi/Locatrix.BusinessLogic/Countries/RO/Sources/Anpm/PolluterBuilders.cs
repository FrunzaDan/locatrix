using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

internal static class PolluterNotes
{
    public const string Register =
        "The register has the large sites that EU rules (Regulation 166/2006) oblige to report: power plants, factories, big farms, landfills and treatment plants. Traffic, heating of homes, small firms and small farms are not in it.";

    public const string Threshold =
        "A site reports an amount only when it is above a threshold set by the EU. When it falls below, it disappears from the register that year, so part of a change can come from that.";

    public const string NoValue =
        "A place without a value has no site that reported this. That does not mean there is no pollution.";

    public const string Where =
        "An amount counts in the place of the site, not where the pollution ends up. A few sites whose place cannot be told count for their county and the country only.";
}

/// <summary><c>ro-polluter-sites</c>: the sites of the register per county, 2016 on. The list of sites has the county but no town.</summary>
public sealed class PolluterSitesBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string AllId = "polluter_sites";
    public const string FarmsId = "polluter_sites_farms";
    public const string WasteId = "polluter_sites_waste";
    public const string IndustryId = "polluter_sites_industry";

    private static IndicatorDefinition Of(string id, string name, string what) => new(id, name,
        $"How many {what} in the county had to report to the EU's register of large polluters in the year.",
        "units", Aggregation.Sum, 0, [GeoLevels.Country], Direction: IndicatorDirection.LowerIsBetter, PartOf: id == AllId ? null : AllId);

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } =
    [
        Of(AllId, "Large polluters that report to the EU", "large sites"),
        Of(FarmsId, "Large polluters: farms", "big pig, poultry and fish farms"),
        Of(WasteId, "Large polluters: waste and wastewater", "landfills, waste plants and large sewage treatment plants"),
        Of(IndustryId, "Large polluters: industry and energy", "power plants, factories, mines and slaughterhouses"),
    ];

    public string DatasetId => "ro-polluter-sites";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public DatasetChecks Checks => new(DatasetId, [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. IndicatorIds], null, IssueSeverity.Error)],
        [new RangeCheck([.. IndicatorIds], 0, 120, [GeoLevels.Nuts3], IssueSeverity.Warning)], [new CoverageCheck(GeoLevels.Nuts3, 42, [.. IndicatorIds], null, IssueSeverity.Error)], [],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var files = await PolluterRegister.LoadAsync(context, PolluterRegister.SitesPackage, ct);
        var observations = files.Years.SelectMany(y => Read(y.Rows, y.Year, context)).ToList();
        var draft = new DatasetDraft(
            DatasetId,
            "Large polluters per county (E-PRTR)",
            "Large sites that must report what they release into air and water and the waste they send away, counted in every county by kind, from 2016 (European Pollutant Release and Transfer Register, ANPM).",
            Categories.Environment, ["pollution", "industry", "farms", "waste", "E-PRTR", "county"],
            [SourceRegistry.AnpmPolluters.Id], TemporalResolution.Annual, "Annual",
            Indicators, files.Urls, files.RetrievedAt, files.UpdatedAt,
            [
                PolluterNotes.Register,
                "The list of sites gives the county, but no town, so there are no values for towns and communes here. The amounts of pollution have them.",
                "Being on the list means that a site is large and must report, not that it breaks a rule.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The kind of a site by the first figure of its activity in the regulation's Annex I: 7 farms, 5 waste and wastewater, the rest industry.</summary>
    public static string? KindOf(string activity) => activity is { Length: > 0 } a ? a[0] switch
    {
        '7' => FarmsId,
        '5' => WasteId,
        >= '1' and <= '9' => IndustryId,
        _ => null,
    } : null;

    /// <summary>One year's sites per county, every county with every kind (0 where none), and the country. Public for tests.</summary>
    public static List<Observation> Read(IReadOnlyList<string[]> rows, string year, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        var counts = new Dictionary<(string Geo, string Indicator), int>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in AnpmTable.Of(rows, "Cod PRTR", PolluterRegister.SitesPackage).Rows)
        {
            context.RowsRead++;
            if (!seen.Add(row["Cod PRTR"]) || row["An raportare"] != year || KindOf(row["Cod activitate"]) is not { } kind)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"The site {row["Cod PRTR"]} is there twice, of another year or without an activity ('{row["Cod activitate"]}'); left out.", year);
                continue;
            }

            foreach (var geo in new[] { CountySeries.MatchCounty(context, row["Județ"], year), context.Geography.CountryCode }.OfType<string>())
            {
                foreach (var indicator in new[] { AllId, kind })
                {
                    counts[(geo, indicator)] = counts.GetValueOrDefault((geo, indicator)) + 1;
                }
            }
        }

        return [.. context.Geography.AtLevel(GeoLevels.Nuts3).Select(c => c.Id).Order(StringComparer.Ordinal).Append(context.Geography.CountryCode)
            .SelectMany(geo => Indicators.Select(i => new Observation(i.Id, geo, year, counts.GetValueOrDefault((geo, i.Id)))))];
    }
}

/// <summary>A dataset of amounts of the register per UAT, county and country: what differs between air, water and waste.</summary>
/// <param name="Indicators">Indicator → the source's codes it adds up and the factor to its unit (kg → t is 0.001).</param>
public sealed record PolluterAmountTable(
    string DatasetId, string Package, string WhatColumn, string AmountColumn, string Title, string Description, IReadOnlyList<string> Tags,
    IReadOnlyList<(IndicatorDefinition Definition, IReadOnlyList<string> Codes, double Factor)> Indicators, IReadOnlyList<string> Notes)
{
    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    private const double KgToTonnes = 0.001;

    private static (IndicatorDefinition, IReadOnlyList<string>, double) Of(string id, string name, string description, string unit, int decimals, double factor, params string[] codes) =>
        (new IndicatorDefinition(id, name, description, unit, Aggregation.Sum, decimals, Derived, Direction: IndicatorDirection.LowerIsBetter), codes, factor);

    private static string Air(string what) => $"Tonnes of {what} that large sites in the place released into the air in the year, as they reported them.";

    private static string Water(string what, string unit) => $"{unit} of {what} that large sites in the place released into rivers, lakes or the sea in the year, as they reported them. Most of these sites are sewage treatment plants of cities.";

    public static readonly PolluterAmountTable IntoAir = new(
        "ro-polluter-air", PolluterRegister.AirPackage, "Cod poluant", "Cantitate totală (kg)",
        "What large polluters release into the air, per municipality (E-PRTR)",
        "Ammonia, methane, nitrogen and sulphur oxides, solvents, carbon monoxide and dust that large sites released into the air, for every municipality, town and commune with such a site, from 2016 (European Pollutant Release and Transfer Register, ANPM).",
        ["air pollution", "emissions", "industry", "farms", "E-PRTR", "uat"],
        [
            Of("air_ammonia_t", "Ammonia from large sites", Air("ammonia (NH3)") + " Almost all of it comes from big pig and poultry farms.", "t", 1, KgToTonnes, "NH3"),
            Of("air_methane_t", "Methane from large sites", Air("methane (CH4)") + " Most of it comes from mines, landfills and farms.", "t", 1, KgToTonnes, "CH4"),
            Of("air_nitrogen_oxides_t", "Nitrogen oxides from large sites", Air("nitrogen oxides (NOx)") + " They come from burning fuel.", "t", 1, KgToTonnes, "NOX"),
            Of("air_sulphur_oxides_t", "Sulphur oxides from large sites", Air("sulphur oxides (SOx)") + " They come mostly from burning coal and from refineries.", "t", 1, KgToTonnes, "SOX"),
            Of("air_solvents_t", "Solvents and other organic vapours from large sites", Air("organic compounds other than methane (NMVOC), such as solvents"), "t", 1, KgToTonnes, "NMVOC"),
            Of("air_carbon_monoxide_t", "Carbon monoxide from large sites", Air("carbon monoxide (CO)"), "t", 1, KgToTonnes, "CO"),
            Of("air_dust_t", "Fine dust (PM10) from large sites", Air("fine dust (PM10)"), "t", 1, KgToTonnes, "PM10"),
        ],
        [
            PolluterNotes.Register, PolluterNotes.Threshold, PolluterNotes.NoValue, PolluterNotes.Where,
            "Carbon dioxide is not here: “CO2 from large industrial sites per municipality (EU emissions trading)” has it for more sites and checked. Metals, dioxins and other substances that few sites report are left out.",
        ]);

    public static readonly PolluterAmountTable IntoWater = new(
        "ro-polluter-water", PolluterRegister.WaterPackage, "Cod poluant", "Cantitate totală (kg)",
        "What large polluters release into water, per municipality (E-PRTR)",
        "Nitrogen, phosphorus, organic matter, zinc and nickel that large sites released into rivers, lakes and the sea, for every municipality, town and commune with such a site, from 2016 (European Pollutant Release and Transfer Register, ANPM).",
        ["water pollution", "wastewater", "industry", "E-PRTR", "uat"],
        [
            Of("water_nitrogen_t", "Nitrogen released into water by large sites", Water("nitrogen", "Tonnes"), "t", 1, KgToTonnes, "TOTAL - NITROGEN"),
            Of("water_phosphorus_t", "Phosphorus released into water by large sites", Water("phosphorus", "Tonnes"), "t", 1, KgToTonnes, "TOTAL - PHOSPHORUS"),
            Of("water_organic_carbon_t", "Organic matter released into water by large sites", Water("organic matter, measured as carbon (TOC),", "Tonnes"), "t", 1, KgToTonnes, "TOTAL ORGANIC CARBON (TOC)"),
            Of("water_zinc_kg", "Zinc released into water by large sites", Water("zinc and its compounds", "Kilograms"), "kg", 0, 1, "ZN AND COMPOUNDS"),
            Of("water_nickel_kg", "Nickel released into water by large sites", Water("nickel and its compounds", "Kilograms"), "kg", 0, 1, "NI AND COMPOUNDS"),
        ],
        [
            PolluterNotes.Register, PolluterNotes.Threshold, PolluterNotes.NoValue, PolluterNotes.Where,
            "A city whose sewage is treated releases what is left after treatment; a town without a large plant has no value, although its sewage may reach the river untreated. Water sent to another site's treatment plant is not counted.",
        ]);

    public static readonly PolluterAmountTable Waste = new(
        "ro-polluter-waste", PolluterRegister.WastePackage, "Tip deșeu", "Cantitate (t)",
        "Waste that large polluters send away, per municipality (E-PRTR)",
        "Tonnes of hazardous and other waste that large sites sent away to be recovered or disposed of, for every municipality, town and commune with such a site, 2016 to 2022 (European Pollutant Release and Transfer Register, ANPM).",
        ["waste", "hazardous waste", "industry", "E-PRTR", "uat"],
        [
            Of("waste_hazardous_t", "Hazardous waste sent away by large sites", "Tonnes of hazardous waste that large sites in the place sent away in the year, in Romania or abroad, to be recovered or disposed of.", "t", 1, 1, "Periculos in tara", "Periculos in afara"),
            Of("waste_other_t", "Other waste sent away by large sites", "Tonnes of waste that is not hazardous and that large sites in the place sent away in the year, to be recovered or disposed of.", "t", 0, 1, "Nepericulos"),
        ],
        [
            PolluterNotes.Register, PolluterNotes.Threshold, PolluterNotes.NoValue, PolluterNotes.Where,
            "It is the waste of the sites that report, not the waste of the people who live there. Recovered and disposed waste are added up, because sites often move it from one to the other between years.",
        ]);

    public (string Indicator, double Factor)? IndicatorOf(string code) =>
        Indicators.Where(i => i.Codes.Contains(code, StringComparer.Ordinal)).Select(i => ((string, double)?)(i.Definition.Id, i.Factor)).FirstOrDefault();
}

/// <summary>Builds one <see cref="PolluterAmountTable"/>.</summary>
public sealed class PolluterAmountsBuilder(PolluterAmountTable table) : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    private static readonly IReadOnlyList<string> Levels = [GeoLevels.Lau, GeoLevels.Nuts3, GeoLevels.Country];

    public string DatasetId => table.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. table.Indicators.Select(i => i.Definition.Id)];

    public DatasetChecks Checks => new(DatasetId, [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. IndicatorIds], null, IssueSeverity.Error)],
        [new RangeCheck([.. IndicatorIds], 0, null, Levels, IssueSeverity.Error)], [], [],
        table.Indicators.ToDictionary(i => i.Definition.Id, i => i.Definition.Decimals, StringComparer.Ordinal));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var files = await PolluterRegister.LoadAsync(context, table.Package, ct);
        var placer = new SeatPlacer(context.Geography, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct));
        var amounts = files.Years.SelectMany(y => PolluterRegister.Amounts(y.Rows, y.Year, table.WhatColumn, table.AmountColumn, context.Issues, table.Package)).ToList();
        var observations = PolluterRegister.PerPlace(amounts, table.IndicatorOf, placer, context);
        context.Issues.Info("value.totals", string.Create(CultureInfo.InvariantCulture,
            $"{amounts.Count} rows of {files.Years.Count} years; {observations.Select(o => o.GeoId).Distinct(StringComparer.Ordinal).Count(g => context.Geography.Matcher.ById(g)?.Level == GeoLevels.Lau)} UATs with a value."));
        var draft = new DatasetDraft(
            table.DatasetId, table.Title, table.Description, Categories.Environment, table.Tags,
            [SourceRegistry.AnpmPolluters.Id, SirutaRegister.Source.Id], TemporalResolution.Annual, "Annual",
            [.. table.Indicators.Select(i => i.Definition)], files.Urls, files.RetrievedAt, files.UpdatedAt, table.Notes);
        return new DatasetBuildOutput(draft, observations);
    }
}
