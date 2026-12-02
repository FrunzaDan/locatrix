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

    public static IReadOnlyList<IDerivedDatasetBuilder> All { get; } = [new RatioDatasetBuilder(EducationPerCapita)];

    /// <summary>"2025-2026" → "2026": population by domicile is measured on 1 January, inside the school year.</summary>
    public static string? SchoolYearPopulationPeriod(string schoolYear) =>
        SchoolNetworkBuilder.SchoolYearOf(schoolYear) is { } year && year == schoolYear
            ? int.Parse(year[5..], CultureInfo.InvariantCulture).ToString("D4", CultureInfo.InvariantCulture)
            : null;
}
