using System.Globalization;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Derived;

/// <summary>The derived (computed) datasets Locatrix publishes. Each one only combines datasets already published.</summary>
public static class DerivedDatasets
{
    public static RatioDatasetSpec EducationPerCapita { get; } = new(
        "ro-education-per-capita",
        "Education units per 1,000 inhabitants",
        "Education units in the school network divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix from two published datasets.",
        Categories.Education,
        ["education", "schools", "per capita", "uat"],
        TemporalResolution.Snapshot,
        "Yearly (per school year)",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "education_units_per_1000", "Education units per 1,000 inhabitants",
                    "Education units (schools, kindergartens, high schools and attached structures) per 1,000 inhabitants by domicile.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "education units ÷ population by domicile × 1,000"),
                new InputIndicator("ro-school-network", "education_units"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SchoolYearPopulationPeriod,
                "School year Y–Y+1 is divided by the population on 1 January of Y+1, the date that falls inside the school year."),
        ]);

    public static RatioDatasetSpec DwellingsPerCapita { get; } = new(
        "ro-dwellings-per-capita",
        "Dwellings completed per 1,000 inhabitants",
        "New dwellings completed during the year divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix from two published INS datasets.",
        Categories.Housing,
        ["housing", "dwellings", "construction", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "dwellings_completed_per_1000", "Dwellings completed per 1,000 inhabitants",
                    "New dwellings completed during the year per 1,000 inhabitants by domicile.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "dwellings completed ÷ population by domicile × 1,000",
                    IndicatorDirection.HigherIsBetter),
                new InputIndicator("ro-dwellings-completed", "dwellings_completed"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SameYear,
                "Dwellings completed in year Y are divided by the population on 1 January of Y."),
        ]);

    /// <summary>Tourism intensity: nights spent in tourist accommodation per 1,000 inhabitants.</summary>
    public static RatioDatasetSpec TourismIntensity { get; } = new(
        "ro-tourism-intensity",
        "Tourism intensity (overnight stays per 1,000 inhabitants)",
        "Nights spent in tourist accommodation divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT) with tourist accommodation, every county and the country. Computed by Locatrix from two published INS datasets.",
        Categories.Tourism,
        ["tourism", "overnight stays", "intensity", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "tourist_nights_per_1000", "Overnight stays per 1,000 inhabitants",
                    "Nights spent in tourist accommodation (at least 5 bed places) per 1,000 inhabitants by domicile.",
                    "per 1,000 inhabitants", Aggregation.None, 1, [],
                    "overnight stays ÷ population by domicile × 1,000"),
                new InputIndicator("ro-tourism-uat", "tourist_nights"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SameYear,
                "Nights spent in year Y are divided by the population on 1 January of Y."),
        ]);

    public static IReadOnlyList<IDerivedDatasetBuilder> All { get; } =
    [
        new RatioDatasetBuilder(EducationPerCapita),
        new RatioDatasetBuilder(DwellingsPerCapita),
        new RatioDatasetBuilder(TourismIntensity),
    ];

    /// <summary>A flow during year Y over the population on 1 January of Y (both annual periods "YYYY").</summary>
    public static string? SameYear(string period) => period.Length == 4 && int.TryParse(period, CultureInfo.InvariantCulture, out _) ? period : null;

    /// <summary>"2025-2026" → "2026": population by domicile is measured on 1 January, inside the school year.</summary>
    public static string? SchoolYearPopulationPeriod(string schoolYear) =>
        SchoolNetworkBuilder.SchoolYearOf(schoolYear) is { } year && year == schoolYear
            ? int.Parse(year[5..], CultureInfo.InvariantCulture).ToString("D4", CultureInfo.InvariantCulture)
            : null;
}
