using System.Text;
using Locatrix.BusinessLogic.Products.Places;

namespace Locatrix.Tests.Products.Places;

/// <summary>A dataset's published values as the place files read them: from yearly files with lists of their own.</summary>
public class PublishedValuesTests
{
    [Fact]
    public void Values_of_yearly_files_are_put_on_the_datasets_own_indicators_places_periods_and_flags()
    {
        var store = new PlaceMemoryStore();
        // The files list places, periods and flags in other places than the dataset does; the later year comes first.
        store.Files["d.json"] = Json("""{"schemaVersion":5,"parts":[{"year":"2024","path":"d-2024.json"},{"year":"2023","path":"d-2023.json"}],"coverage":{}}""");
        store.Files["d-2024.json"] = Json("""
            {"schemaVersion":5,"indicators":["people","unlisted"],"places":["XX_1","XX_2","XX_9"],"periods":["2024"],"flags":["e","p"],
             "series":[{"indicator":0,"period":0,"values":[1,2,9],"flags":[null,1,0]},{"indicator":1,"period":0,"values":[7,null,7]}]}
            """);
        store.Files["d-2023.json"] = Json("""
            {"schemaVersion":5,"indicators":["people"],"places":["XX_2","XX_9"],"periods":["2022","2023"],"flags":["p"],
             "series":[{"indicator":0,"period":0,"places":[1],"values":[8]},{"indicator":0,"period":1,"values":[3,null],"flags":0}]}
            """);
        var dataset = PlaceWorld.Create().Datasets.Single(d => d.Id == "xx-population") with { ObservationsPath = "d.json" };

        var values = PublishedValues.Read(store, dataset, new Dictionary<string, int> { ["XX_2"] = 0, ["XX_1"] = 1 });

        Assert.Equal(["2023", "2024"], values.Periods); // 2022 has only a value of a place left out
        Assert.Equal(
            [(0, 0, "2023", 3.0, "p"), (0, 0, "2024", 2.0, "p"), (0, 1, "2024", 1.0, null)],
            Enumerable.Range(0, values.Count)
                .Select(r => (values.Indicator(r), values.Place(r), values.Periods[values.Period(r)], values.Value(r), values.Flags[values.Flag(r)])).Order());
        Assert.Equal([new KeyValuePair<string, int>("unlisted", 2)], values.UnknownIndicators);
        Assert.Equal([new KeyValuePair<string, int>("XX_9", 2)], values.UnknownPlaces);
    }

    private static byte[] Json(string text) => Encoding.UTF8.GetBytes(text);
}
