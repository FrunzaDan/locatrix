using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

/// <summary>TEMPO answers an occasional transient HTTP 500: the client retries it, and nothing else.</summary>
public sealed class TempoClientTests : IDisposable
{
    // Cut from the real POP107D metadata cached on 2026-12-02 (first option of each dimension, other fields left out).
    private const string Pop107dMetadata = """
        {"matrixName":"POPULATIA DUPA DOMICILIU la 1 ianuarie pe grupe de varsta si varste, sexe, judete si localitati",
         "ultimaActualizare":"02-10-2026",
         "dimensionsMap":[
           {"dimCode":1,"label":"Varste si grupe de varsta","options":[{"label":"Total","nomItemId":1,"offset":1,"parentId":null}]},
           {"dimCode":2,"label":"Sexe","options":[{"label":"Total ","nomItemId":105,"offset":1,"parentId":null}]},
           {"dimCode":3,"label":"Judete","options":[{"label":"TOTAL","nomItemId":112,"offset":1,"parentId":null}]},
           {"dimCode":4,"label":"Localitati ","options":[{"label":"1017 MUNICIPIUL ALBA IULIA","nomItemId":113,"offset":2,"parentId":3064}]},
           {"dimCode":5,"label":"Ani","options":[{"label":"Anul 1992","nomItemId":4285,"offset":1,"parentId":null}]},
           {"dimCode":6,"label":"UM: Numar persoane","options":[{"label":"Numar persoane","nomItemId":9685,"offset":1,"parentId":null}]}],
         "details":{"nomJud":3,"nomLoc":4,"matMaxDim":6,"matUMSpec":0,"matSiruta":1,"matRegJ":0,"matTime":5}}
        """;

    private readonly string _directory = Directory.CreateTempSubdirectory("locatrix-tempo-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    [Fact]
    public async Task Retries_an_http_500_and_reads_the_answer()
    {
        var raw = new FlakyRawStore(Pop107dMetadata, _directory, 500, 503);
        var client = new TempoClient(raw) { RetryDelay = TimeSpan.Zero };

        var matrix = await client.GetMatrixAsync("POP107D", TestContext.Current.CancellationToken);

        Assert.Equal(3, raw.Calls);
        Assert.Equal(6, matrix.Dimensions.Count);
        Assert.Equal("1017 MUNICIPIUL ALBA IULIA", matrix.Dimensions[3].Options[0].Label);
    }

    [Fact]
    public async Task Gives_up_after_three_attempts()
    {
        var raw = new FlakyRawStore(Pop107dMetadata, _directory, 500, 500, 500);
        var client = new TempoClient(raw) { RetryDelay = TimeSpan.Zero };

        var error = await Assert.ThrowsAsync<SourceUnavailableException>(() => client.GetMatrixAsync("POP107D", TestContext.Current.CancellationToken));

        Assert.Equal((500, TempoClient.Attempts), (error.StatusCode, raw.Calls));
    }

    [Theory]
    [InlineData(404)] // not a transient failure
    [InlineData(0)] // a timeout: the pivot can hang for hours, so it is not tried again
    public async Task Does_not_retry_other_failures(int status)
    {
        var raw = new FlakyRawStore(Pop107dMetadata, _directory, status);
        var client = new TempoClient(raw) { RetryDelay = TimeSpan.Zero };

        await Assert.ThrowsAsync<SourceUnavailableException>(() => client.GetMatrixAsync("POP107D", TestContext.Current.CancellationToken));

        Assert.Equal(1, raw.Calls);
    }

    [Fact]
    public async Task Does_not_start_again_after_the_raw_stores_own_attempts()
    {
        var raw = new FlakyRawStore(Pop107dMetadata, _directory, 500) { Attempts = 5 };
        var client = new TempoClient(raw) { RetryDelay = TimeSpan.Zero };

        await Assert.ThrowsAsync<SourceUnavailableException>(() => client.GetMatrixAsync("POP107D", TestContext.Current.CancellationToken));

        Assert.Equal(1, raw.Calls);
    }

    /// <summary>Fails with the given HTTP statuses, in order, then serves <paramref name="json"/>.</summary>
    private sealed class FlakyRawStore(string json, string directory, params int[] failures) : IRawStore
    {
        public int Calls { get; private set; }

        public int Attempts { get; init; } = 1;

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            Calls++;
            if (Calls <= failures.Length)
            {
                throw new SourceUnavailableException(url, failures[Calls - 1]) { Attempts = Attempts };
            }

            var path = Path.Combine(directory, $"{Guid.NewGuid():N}.json");
            File.WriteAllText(path, json);
            return Task.FromResult(new RawFile(url, path, "test", DateTimeOffset.UnixEpoch, FromCache: false));
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => GetAsync(sourceId, url, ct);
    }
}
