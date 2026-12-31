using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Aep;

/// <summary>
/// The mayors and the councils are read once a run and used by several steps: every step must still give the same values,
/// issues and row count, and record the same requests, as if it had read the files itself. Counts and candidates made up.
/// </summary>
public sealed class AepSharedReadsTests : IDisposable
{
    private const string Psd = "PARTIDUL SOCIAL DEMOCRAT";
    private const string Pnl = "PARTIDUL NAȚIONAL LIBERAL";

    private readonly LoggingRawStore _raw = new();
    private readonly GeographyReference _geography = TestGeography.Create();

    public void Dispose() => _raw.Dispose();

    private sealed record Step<T>(T Result, IReadOnlyList<BuildIssue> Issues, int RowsRead, IReadOnlyList<(string Source, string Url)> Requests);

    /// <summary>Runs the work as a step does: a context and a request log of its own.</summary>
    private async Task<Step<T>> RunAsync<T>(Func<BuildContext, Task<T>> work)
    {
        var context = new BuildContext(_raw, _geography, new IssueLog());
        using var requests = RawRequestLog.Begin();
        var result = await work(context);
        return new Step<T>(result, context.Issues.Issues, context.RowsRead, [.. requests.Log.Requests.Select(r => (r.SourceId, r.Url))]);
    }

    private static void AssertSame<T>(Step<T> first, Step<T> second)
    {
        Assert.NotEmpty(first.Issues);
        Assert.Equal(first.Issues, second.Issues);
        Assert.True(first.RowsRead > 0);
        Assert.Equal(first.RowsRead, second.RowsRead);
        Assert.Equal(first.Requests, second.Requests);
    }

    private void Body(string urlPart, string text) => _raw.Bodies[urlPart] = Encoding.UTF8.GetBytes(text);

    private void Package(string id, string licence, params string[] files) =>
        _raw.Bodies["package_show?id=" + id] = JsonSerializer.SerializeToUtf8Bytes(new
        {
            success = true,
            result = new { name = id, title = id, license_id = licence, resources = files.Select(f => new { url = "https://data.gov.ro/files/" + f }) },
        });

    [Fact]
    public async Task A_council_election_is_read_once_and_every_step_gets_its_issues_rows_and_requests()
    {
        const string Header = "county_name,uat_name,uat_siruta,c,\"PARTIDUL SOCIAL DEMOCRAT-voturi\",\"PARTIDUL SOCIAL DEMOCRAT-mandate\",\"PARTIDUL NAȚIONAL LIBERAL-voturi\",\"PARTIDUL NAȚIONAL LIBERAL-mandate\"\n";
        Body("pv_final_cntry_cl.csv", Header + "ALBA,,,99,60,6,39,3\n");
        Body("pv_final_cnty_cl_ab.csv", Header + "ALBA,\"MUNICIPIUL ALBA IULIA\",1017,100,60,6,40,3\n");
        Body("pv_final_cnty_cl_", Header);
        var file = AepCouncilElections.Files[AepCouncilElections.Local].Single(f => f.Election.Year == "2020") with { OnBallot = ["psd", "pnl"] };
        var localities = UatLocalities.FromSiruta([], _geography);
        Task<AepCouncilYear> Read(BuildContext context) =>
            AepCouncils.ReadAsync(AepCouncilElections.Local, file, context, localities, TestContext.Current.CancellationToken);
        var loads = AepCouncils.Loads(AepCouncilElections.Local, "2020");

        var first = await RunAsync(Read);
        var second = await RunAsync(Read);

        Assert.Equal(loads + 1, AepCouncils.Loads(AepCouncilElections.Local, "2020"));
        AssertSame(first, second);
        Assert.Contains(second.Issues, i => i.Severity == IssueSeverity.Warning && i.Code == "source.national_total");
        Assert.Equal(43, second.Requests.Count);
        Assert.Equal(second.Requests.Select(r => r.Url), second.Result.Urls);
        Assert.Equal(first.Result.Urls, second.Result.Urls);
        Assert.Equal((6d, 3d), (second.Result.Places["RO_1017"].SeatsOf(Psd), second.Result.Places["RO_1017"].SeatsOf(Pnl)));

        // A county's file changed: read again.
        Body("pv_final_cnty_cl_ab.csv", Header + "ALBA,\"MUNICIPIUL ALBA IULIA\",1017,100,40,3,60,6\n");
        var changed = await RunAsync(Read);
        Assert.Equal(loads + 2, AepCouncils.Loads(AepCouncilElections.Local, "2020"));
        Assert.Equal(6, changed.Result.Places["RO_1017"].SeatsOf(Pnl));
    }

    [Fact]
    public async Task The_mayors_are_read_once_and_a_step_that_shortens_a_partys_name_does_not_change_the_shared_result()
    {
        const string Header2012 = "TUR;DEN_JUD;DEN_CIRC;SV;TIPPV;MAN_1;DENP\n";
        const string Header2016 = "Alegeri,NumeJudet,Siruta,Localitate,TipCompetitor,Competitor,NumarMandate\n";
        Body(_geography.SourceUrl, "SIRUTA;DENLOC;CODP;JUD;SIRSUP;TIP;NIV;MED;REGIUNE;FSJ;FS2;FS3;FSL;RANG;NUTS;LAU\n1017;MUNICIPIUL ALBA IULIA;0;1;10;1;2;1;7;1;1;1;1;1;RO121;1017\n");
        Package(AepMayorPartyBuilder.Local2020Package, SourceRegistry.CkanCcBy40, AepMayorPartyBuilder.Local2020File);
        Package(AepElections.Local2012Package, SourceRegistry.CkanOglRou10, [.. AepElections.Local2012Files]);
        Package(AepElections.Local2016Package, SourceRegistry.CkanOglRou10, AepMayorPartyBuilder.Local2016MandatesFile);
        Package(AepElections.Local2016RerunPackage, SourceRegistry.CkanOglRou10, AepMayorPartyBuilder.Local2016FinalMandatesFile);
        Body(AepMayorPartyBuilder.Local2020File, $"Tip;county_name;uat_name;uat_siruta;Competitor;VVE\nP;ALBA;MUNICIPIUL ALBA IULIA;1017;{Psd};300\n");
        foreach (var name in AepElections.Local2012Files)
        {
            Body(name, Header2012 + (name == "centru.csv" ? "1;ALBA;MUNICIPIUL ALBA IULIA;0;1;1;PARTIDUL POPORULUI - DAN DIACONESCU\n" : ""));
        }

        Body(AepMayorPartyBuilder.Local2016MandatesFile, Header2016 + $"PRIMARI,ALBA,1017,MUNICIPIUL ALBA IULIA,Partid,{Pnl},1\n");
        Body(AepMayorPartyBuilder.Local2016FinalMandatesFile, Header2016 + $"PRIMARI,ALBA,1017,MUNICIPIUL ALBA IULIA,Partid,{Pnl},1\n");
        Body("pv_final_cntry_p.csv", $"county_name,\"{Psd}-voturi\",\"{Psd}-mandate\"\nALBA,50,1\n");
        Body("pv_final_cnty_p_", $"uat_siruta,\"PLACEHOLDER A-{Psd}-voturi\",\"PLACEHOLDER B-voturi\"\n1017,50,40\n");
        Body("pv_final_cnty_pcj_b.csv", $"uat_siruta,\"PLACEHOLDER C-{Psd}-voturi\"\n179141,60\n");
        var loads = AepMayorPartyBuilder.WinnersLoads;

        var first = await RunAsync(c => new AepMayorPartyBuilder().BuildAsync(c, TestContext.Current.CancellationToken));
        var second = await RunAsync(c => new AepMayorPartyBuilder().BuildAsync(c, TestContext.Current.CancellationToken));

        Assert.Equal(loads + 1, AepMayorPartyBuilder.WinnersLoads);
        AssertSame(first, second);
        Assert.Contains(second.Issues, i => i.Code == "source.party_abbreviated");
        Assert.DoesNotContain(second.Issues, i => i.Message.Contains("PLACEHOLDER", StringComparison.Ordinal) || i.Message.Contains("DIACONESCU", StringComparison.Ordinal));
        Assert.Equal(first.Result.Observations, second.Result.Observations);
        Assert.Equal(5, second.Result.Observations.Count);
        Assert.Equal(first.Result.Dataset.SourceUrls, second.Result.Dataset.SourceUrls);
        Assert.Equal(["PARTIDUL NAȚIONAL LIBERAL", "PARTIDUL SOCIAL DEMOCRAT", "PP-DD"],
            second.Result.Dataset.Indicators[0].Categories!.Select(c => c.Label).Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("PARTIDUL ALIANŢA LIBERALILOR ŞI DEMOCRAŢILOR – ALDE")]
    [InlineData("PARTIDUL POPORULUI - DAN DIACONESCU")]
    [InlineData("MIŞCAREA PENTRU BOTOŞANI")]
    [InlineData("Mișcarea pentru Botoșani")]
    public void A_remembered_name_is_the_one_worked_out_afresh(string written)
    {
        var names = new AepNames();
        for (var i = 0; i < 2; i++)
        {
            Assert.Equal(NameNormalizer.Key(written), names.Key(written));
            Assert.Equal((AepCompetitors.CouncilParty(written), NameNormalizer.Key(AepCompetitors.CouncilParty(written))), names.Party(written));
        }
    }
}
