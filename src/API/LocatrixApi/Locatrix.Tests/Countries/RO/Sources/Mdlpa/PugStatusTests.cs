using System.Globalization;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

public class PugStatusTests
{
    // The markup of the register's table (read 2026-12-26), shortened; the places are those of the test geography.
    private static string Page(string rows, string status = "Stadiu") => $"""
        <table id="registru_documentatii_table" class="table registry-table">
          <thead><tr>
            <th>Siruta</th> <th>Tip</th> <th>Denumire</th> <th>Județ</th> <th>UAT</th> <th>{status}</th> <th>Date spațiale</th>
          </tr></thead>
          <tbody>{rows}</tbody>
        </table>
        """;

    private static string Row(string siruta, string kind, string status) => $"""
        <tr>
          <td>{siruta}</td> <td>{kind}</td> <td>Plan &amp; regulament</td> <td>ALBA</td> <td>X</td>
          <td><span class="badge" style="background-color: rgba(0, 68, 27, 0.75)">{status}</span></td>
          <td><span class="badge">Indisponibile</span></td>
        </tr>
        """;

    [Fact]
    public void Reads_one_status_per_place_and_flags_the_unknown_as_a_gap()
    {
        var context = CountyFixtures.Context();
        var page = Page(Row("1017", "PUG", "În vigoare") + Row("1017", "PUZ", "Necesită actualizare") + Row("1213", "PUG", "Necunoscut")
            + Row("179132", "PUG", "Altceva") + Row("999999", "PUG", "În vigoare"));

        var observations = PugStatusBuilder.Read(PugStatusBuilder.Rows(page), "2026", context);

        Assert.Equal([("RO_1017", 1d, null), ("RO_1213", 4d, "unknown")], observations.Select(o => (o.GeoId, o.Value, o.Flag)));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("Altceva", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("999999", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.town_plans" && i.Message.Contains(1.ToString(CultureInfo.InvariantCulture) + " other plans", StringComparison.Ordinal));
    }

    [Fact]
    public void Stops_when_the_table_changes()
    {
        Assert.Throws<InvalidDataException>(() => PugStatusBuilder.Rows("<p>Mentenanță</p>"));
        Assert.Throws<InvalidDataException>(() => PugStatusBuilder.Rows(Page(Row("1017", "PUG", "În vigoare"), "Alt titlu")));
        Assert.Throws<InvalidDataException>(() => PugStatusBuilder.Read([new PlanRow("1017", "PUZ", "În vigoare")], "2026", CountyFixtures.Context()));
    }
}
