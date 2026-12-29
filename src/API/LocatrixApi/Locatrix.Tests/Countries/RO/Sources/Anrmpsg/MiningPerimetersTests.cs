using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anrmpsg;

namespace Locatrix.Tests.Countries.RO.Sources.Anrmpsg;

/// <summary>Three real perimeters of the regulator's layer (2026-12-29).</summary>
public class MiningPerimetersTests
{
    private static byte[] Sample => File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "anrmpsg-mining-sample.geojson"));

    [Fact]
    public void Reads_substances_dates_and_shapes()
    {
        var issues = new IssueLog();

        var list = MiningPerimeters.Read(Sample, 3, default, issues);

        Assert.Equal("2025-07-21", list.AsOf);
        Assert.Empty(issues.Issues);
        var baita = list.Perimeters.Single(p => p.Name == "Baita Bihor");
        Assert.Equal(["bismuth", "molybdenum", "limestone", "tungsten"], baita.Substances);
        Assert.Equal("metals", baita.Group);
        Assert.Equal("coal-peat", list.Perimeters.Single(p => p.Name == "Lupeni Nord").Group);
        Assert.All(list.Perimeters, p =>
        {
            Assert.Matches(@"^\d{4}-\d\d-\d\d$", p.From!);
            Assert.True(string.CompareOrdinal(p.From, p.Until) < 0);
            Assert.InRange(Laea3035.Project(p.Area).Area / 1_000_000, 0.01, 100);
        });
    }

    [Fact]
    public void Refuses_an_answer_cut_short() =>
        Assert.Contains("its count is 329", Assert.Throws<InvalidDataException>(() => MiningPerimeters.Read(Sample, 329, default, new IssueLog())).Message, StringComparison.Ordinal);

    [Fact]
    public void Shows_a_new_substance_as_other_and_says_so()
    {
        var changed = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(Sample).Replace("\"bismuth\"", "\"unobtainium\"", StringComparison.Ordinal));
        var issues = new IssueLog();

        Assert.Equal(MiningPerimeters.Other, MiningPerimeters.Read(changed, 3, default, issues).Perimeters.Single(p => p.Name == "Baita Bihor").Group);
        Assert.Single(issues.Issues, i => i.Message.Contains("unobtainium (1)", StringComparison.Ordinal));
    }
}
