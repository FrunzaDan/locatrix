using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

public class SchoolDirectoryTests
{
    [Fact]
    public void Reads_school_codes_below_title_rows()
    {
        // The private-schools sheet of the 2020-2021 network (first ten columns).
        IReadOnlyList<string[]> rows =
        [
            ["", "", "", ""],
            ["Generat la data: 22/10/2020 12:17"],
            ["REȚEAUA ȘCOLARĂ A UNITĂȚILOR DE ÎNVĂȚĂMÂNT PRIVAT"],
            [],
            ["An", "Judet PJ", "Localitate PJ", "Mediu loc. PJ", "Cod SIIIR PJ", "Denumire PJ", "Localitate unitate", "Cod SIRUTA unitate", "Mediu loc. unitate", "Cod SIIIR unitate"],
            ["2020-2021", "AB", "ALBA IULIA", "URBAN", "0161202809", "GRADINITA CU PROGRAM NORMAL \"EMANUEL\" ALBA IULIA", "ALBA IULIA", "1026", "URBAN", "0161202809"],
            ["2020-2021", "AB", "ALBA IULIA", "URBAN", "0161202447", "GRADINITA CU PROGRAM NORMAL \"LICURICI\" ALBA IULIA", "ALBA IULIA", "1026", "URBAN", "0161202447"],
        ];

        var codes = SchoolDirectory.ReadCodes(rows, new IssueLog(), "2020-2021");

        Assert.Equal(2, codes.Count);
        Assert.Equal("1026", codes["0161202809"]);
    }

    [Fact]
    public void Looks_a_school_up_in_its_own_year_first_then_in_the_nearest_year()
    {
        var schools = new SchoolDirectory(new Dictionary<string, IReadOnlyDictionary<string, string>>
        {
            ["2025-2026"] = new Dictionary<string, string> { ["0161102422"] = "1026" },
            ["2024-2025"] = new Dictionary<string, string> { ["0161102422"] = "1222", ["0161102856"] = "1222" },
            ["2021-2022"] = new Dictionary<string, string> { ["0161102856"] = "1035", ["1661305949"] = "69900" },
        });

        Assert.Equal(("1026", "2025-2026"), schools.Locate("0161102422", "2025-2026")!.Value);
        Assert.Equal(("1222", "2024-2025"), schools.Locate("0161102856", "2025-2026")!.Value);
        Assert.Equal(("69900", "2021-2022"), schools.Locate("1661305949", "2025-2026")!.Value);
        Assert.Null(schools.Locate("4061304226", "2025-2026"));
        Assert.Equal("2025-2026", SchoolDirectory.SchoolYearOfExam(2026));
    }
}
