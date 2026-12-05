using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO;

/// <summary>
/// Romania's words and headline indicators for the catalog (ADR-0029, status task 4): the name, plural and count forms
/// of each geographic level, the dashboard's featured indicators and the category names. The web app reads them from
/// the catalog instead of its deployment configuration. English here; other languages through
/// <c>Localisation/&lt;language&gt;/*.json</c>, except the count forms, which differ in shape per language.
/// </summary>
public static class RomaniaCatalogContent
{
    /// <summary>The levels, coarse first, with whether the catalog publishes their boundaries.</summary>
    public static IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries)
    {
        ArgumentNullException.ThrowIfNull(boundaries);
        return
        [
            new GeoLevelInfo(GeoLevels.Country, "Country", false, "Countries", Counts(
                english: ("{n} country", "{n} countries"),
                romanian: ("{n} țară", "{n} țări", "{n} de țări"))),
            new GeoLevelInfo(GeoLevels.Nuts2, "Development region", boundaries.ContainsKey(GeoLevels.Nuts2), "Development regions", Counts(
                english: ("{n} development region", "{n} development regions"),
                romanian: ("{n} regiune de dezvoltare", "{n} regiuni de dezvoltare", "{n} de regiuni de dezvoltare"))),
            new GeoLevelInfo(GeoLevels.Nuts3, "County", boundaries.ContainsKey(GeoLevels.Nuts3), "Counties", Counts(
                english: ("{n} county", "{n} counties"),
                romanian: ("{n} județ", "{n} județe", "{n} de județe"))),
            new GeoLevelInfo(GeoLevels.Lau, "Municipality (UAT)", boundaries.ContainsKey(GeoLevels.Lau), "Municipalities", Counts(
                english: ("{n} municipality", "{n} municipalities"),
                romanian: ("{n} localitate", "{n} localități", "{n} de localități"))),
        ];
    }

    /// <summary>
    /// Count forms by CLDR plural category: English one/other; Romanian one (1), few (0, 2–19, 101–119…) and other
    /// (20 and up, with "de": "20 de județe"). Romanian forms are Locatrix's own wording.
    /// </summary>
    private static Dictionary<string, IReadOnlyDictionary<string, string>> Counts(
        (string One, string Other) english, (string One, string Few, string Other) romanian) => new(StringComparer.Ordinal)
        {
            ["en"] = new Dictionary<string, string>(StringComparer.Ordinal) { ["one"] = english.One, ["other"] = english.Other },
            ["ro"] = new Dictionary<string, string>(StringComparer.Ordinal)
            {
                ["one"] = romanian.One,
                ["few"] = romanian.Few,
                ["other"] = romanian.Other,
            },
        };

    /// <summary>
    /// The dashboard's headline indicators: national values with their change over <c>Lag</c> periods, and county
    /// rankings. Moved from the web app's <c>environments/country-content.ts</c>; an entry whose dataset or indicator is
    /// not in the catalog is reported by the pipeline and not shown.
    /// </summary>
    public static FeaturedIndicators Featured { get; } = new(
        [
            new FeaturedKpi("ro-population-nuts3", "population", "Population", 10),
            new FeaturedKpi("ro-gdp-nuts3", "gdp_per_inhabitant", "GDP per inhabitant", 1),
            new FeaturedKpi("ro-registered-unemployment", "unemployment_rate", "Registered unemployment rate", 12),
        ],
        [
            new FeaturedRanking("ro-gdp-nuts3", "gdp_per_inhabitant", "Highest GDP per inhabitant", RankingMode.Value),
            new FeaturedRanking("ro-registered-unemployment", "unemployment_rate", "Highest registered unemployment", RankingMode.Value),
            new FeaturedRanking("ro-population-nuts3", "population", "Fastest population growth", RankingMode.Growth, 10),
            new FeaturedRanking("ro-population-nuts3", "population", "Fastest population decline", RankingMode.Decline, 10),
        ]);

    /// <summary>Level id → its English name ("County"), for the credits' notes on computed levels.</summary>
    public static IReadOnlyDictionary<string, string> LevelNames { get; } =
        Levels(new Dictionary<string, string>()).ToDictionary(l => l.Id, l => l.Name, StringComparer.Ordinal);

    /// <summary>Display names of the <see cref="Domain.Catalog.Categories"/> ids.</summary>
    public static IReadOnlyList<CategoryInfo> Categories { get; } =
    [
        new(Domain.Catalog.Categories.Demographics, "Demographics"),
        new(Domain.Catalog.Categories.Economy, "Economy"),
        new(Domain.Catalog.Categories.Labour, "Labour"),
        new(Domain.Catalog.Categories.Education, "Education"),
        new(Domain.Catalog.Categories.Health, "Health"),
        new(Domain.Catalog.Categories.Infrastructure, "Infrastructure"),
        new(Domain.Catalog.Categories.Housing, "Housing"),
        new(Domain.Catalog.Categories.Environment, "Environment"),
        new(Domain.Catalog.Categories.Transport, "Transport"),
        new(Domain.Catalog.Categories.Tourism, "Tourism"),

        // ADR-0047 (wave 15): published only once a dataset or overlay uses them. Parents (one level): environment over climate and hazards,
        // society over civic and safety; `administration` holds no dataset any more and opens `land` (alias).
        new(Domain.Catalog.Categories.PublicMoney, "Public money"),
        new(Domain.Catalog.Categories.Climate, "Climate", Domain.Catalog.Categories.Environment),
        new(Domain.Catalog.Categories.Hazards, "Hazards", Domain.Catalog.Categories.Environment),
        new(Domain.Catalog.Categories.Land, "Land and buildings", Aliases: [Domain.Catalog.Categories.Administration]),
        new(Domain.Catalog.Categories.Heritage, "Heritage and culture"),
        new(Domain.Catalog.Categories.Society, "Society"),
        new(Domain.Catalog.Categories.Civic, "Civic life", Domain.Catalog.Categories.Society),
        new(Domain.Catalog.Categories.Safety, "Safety and justice", Domain.Catalog.Categories.Society),
    ];
}
