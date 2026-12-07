using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.BusinessLogic.Sources.Osm;

namespace Locatrix.Tests.Core.Countries;

/// <summary>
/// Country words and ids that generic modules take from the pack (wave 20 M2, plan Q4): the published texts and ids of
/// Romania stay what they were.
/// </summary>
public class CountryTextsTests
{
    private static readonly RomaniaPack Romania = new(null!, null!, null!);

    [Fact]
    public void Neighbours_are_joined_with_the_conjunction_and_default_to_neighbouring_countries()
    {
        Assert.Equal("Bulgaria or Hungary", CountryTexts.Neighbours(Romania, "or"));
        Assert.Equal("Bulgaria and Hungary", CountryTexts.Neighbours(Romania, "and"));
        Assert.Equal("A, B and C", CountryTexts.Neighbours(new BarePack(["A", "B", "C"]), "and"));
        Assert.Equal("A", CountryTexts.Neighbours(new BarePack(["A"]), "and"));
        Assert.Equal("neighbouring countries", CountryTexts.Neighbours(new BarePack(), "or"));
        Assert.Equal(("the lowest-level polygons", "the national statistics office"), (((ICountryPack)new BarePack()).LowestLevelPolygonsName, ((ICountryPack)new BarePack()).StatisticsOffice));
    }

    [Fact]
    public void Romanias_words_for_the_generic_modules_are_the_published_ones()
    {
        Assert.Equal("ANCPI's UAT polygons", Romania.LowestLevelPolygonsName);
        Assert.Equal("INS", Romania.StatisticsOffice);
        Assert.Equal("P1770", Romania.HeritageRegister.WikidataProperty);
    }

    [Fact]
    public void Generic_dataset_ids_are_made_from_the_country_code_and_stay_as_published()
    {
        Assert.Equal("ro-osm-health-distance", new OsmHealthDistanceBuilder(null!, Romania.Code).DatasetId);
        Assert.Equal("ro-population-grid-uat", new PopulationGridBuilder(Romania.Code).DatasetId);
        Assert.Equal("xx-population-grid-uat", new PopulationGridBuilder("XX").DatasetId);
    }
}
