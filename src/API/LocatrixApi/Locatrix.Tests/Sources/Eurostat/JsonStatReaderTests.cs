using System.Text;
using Locatrix.BusinessLogic.Sources.Eurostat;

namespace Locatrix.Tests.Sources.Eurostat;

public class JsonStatReaderTests
{
    [Fact]
    public void Decodes_sparse_row_major_values()
    {
        const string json = """
        {"label":"Population","updated":"2026-11-19","id":["unit","geo","time"],"size":[1,2,2],
         "dimension":{"unit":{"category":{"index":{"NR":0}}},
                      "geo":{"category":{"index":{"RO111":0,"RO321":1}}},
                      "time":{"category":{"index":{"2024":0,"2025":1}}}},
         "value":{"0":555957,"1":556894,"3":1709191}}
        """;

        var data = JsonStatReader.Read(Encoding.UTF8.GetBytes(json));

        Assert.Equal("2026-11-19", data.Updated);
        Assert.Equal(3, data.Cells.Count); // index 2 (RO321/2024) is missing in the sparse map
        var last = data.Cells.Single(c => c.Value == 1709191);
        Assert.Equal(("RO321", "2025"), (last.Categories["geo"], last.Categories["time"]));
    }

    [Fact]
    public void Throws_on_api_error_payload() =>
        Assert.Throws<InvalidDataException>(() => JsonStatReader.Read(Encoding.UTF8.GetBytes("""{"error":{"status":400}}""")));
}
