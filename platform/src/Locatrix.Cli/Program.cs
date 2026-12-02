using System.Text;
using Locatrix.Ingestion.Datasets;
using Locatrix.Ingestion.Derived;
using Locatrix.Ingestion.Geography;
using Locatrix.Ingestion.Overlays;
using Locatrix.Ingestion.Pipeline;
using Locatrix.Ingestion.Raw;
using Locatrix.Ingestion.Sources.InsTempo;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

// Locatrix data pipeline.
//   dotnet run --project platform/src/Locatrix.Cli -- build [--refresh] [--only <datasetId>] [--out <dir>] [--raw <dir>]

Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

if (args.Length == 0 || args[0] is "-h" or "--help" || args[0] != "build")
{
    Console.WriteLine("""
        Locatrix data pipeline

        Usage: locatrix build [options]

          --refresh          Ignore the raw download cache and fetch every source again
          --only <id>        Build a single dataset (and the derived datasets that use it) or a single
                             overlay; everything else keeps its published version
          --out <dir>        Output directory   (default: <repo>/apps/web/public/data)
          --raw <dir>        Raw cache directory (default: <repo>/data/raw)
        """);
    return args.Length == 0 || args[0] is "-h" or "--help" ? 0 : 2;
}

string? Option(string name)
{
    var i = Array.IndexOf(args, name);
    return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
}

var repoRoot = FindRepoRoot(Directory.GetCurrentDirectory());
var outDir = Path.GetFullPath(Option("--out") ?? Path.Combine(repoRoot, "apps", "web", "public", "data"));
var rawDir = Path.GetFullPath(Option("--raw") ?? Path.Combine(repoRoot, "data", "raw"));

var builder = Host.CreateApplicationBuilder();
builder.Logging.ClearProviders();
builder.Logging.AddSimpleConsole(o =>
{
    o.SingleLine = true;
    o.TimestampFormat = "HH:mm:ss ";
});
builder.Logging.AddFilter("System.Net.Http", LogLevel.Warning);

builder.Services.AddSingleton(new RawStoreOptions { Directory = rawDir, Refresh = args.Contains("--refresh") });
builder.Services.AddHttpClient<RawStore>(http =>
{
    http.Timeout = TimeSpan.FromMinutes(5);
    http.DefaultRequestHeaders.UserAgent.ParseAdd("Locatrix-DataPipeline/0.1");
});
builder.Services.AddSingleton<TempoClient>();
builder.Services.AddSingleton<BoundaryBuilder>();
builder.Services.AddSingleton<UatBoundaryBuilder>();
builder.Services.AddSingleton<PipelineRunner>();

// Dataset builders — register new datasets here.
builder.Services.AddSingleton<IDatasetBuilder>(_ => EurostatRegionalBuilder.Population());
builder.Services.AddSingleton<IDatasetBuilder>(_ => EurostatRegionalBuilder.Gdp());
builder.Services.AddSingleton<IDatasetBuilder, AnofmUnemploymentBuilder>();
builder.Services.AddSingleton<IDatasetBuilder, TempoUatPopulationBuilder>();
builder.Services.AddSingleton<IDatasetBuilder, SchoolNetworkBuilder>();
builder.Services.AddSingleton<IDatasetBuilder, ProtectedAreaShareBuilder>();
foreach (var derived in DerivedDatasets.All)
{
    builder.Services.AddSingleton(derived);
}

// Map overlays (ADR-0013) — register new overlays here.
builder.Services.AddSingleton<IOverlayBuilder, ProtectedAreasOverlayBuilder>();
builder.Services.AddSingleton<IOverlayBuilder, WeatherStationsOverlayBuilder>();
builder.Services.AddSingleton<IOverlayBuilder, AirQualityStationsOverlayBuilder>();
builder.Services.AddSingleton<IOverlayBuilder, EarthquakesOverlayBuilder>();

using var host = builder.Build();
var logger = host.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Locatrix");
logger.LogInformation("Output: {Out}  Raw cache: {Raw}", outDir, rawDir);

using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) =>
{
    e.Cancel = true;
    cts.Cancel();
};

var runner = host.Services.GetRequiredService<PipelineRunner>();
return await runner.RunAsync(new PipelineOptions(outDir, Option("--only")), cts.Token);

static string FindRepoRoot(string start)
{
    for (var dir = new DirectoryInfo(start); dir is not null; dir = dir.Parent)
    {
        if (Directory.Exists(Path.Combine(dir.FullName, "platform")) && Directory.Exists(Path.Combine(dir.FullName, "apps")))
        {
            return dir.FullName;
        }
    }

    throw new InvalidOperationException("Repository root not found (expected 'platform' and 'apps' folders). Use --out and --raw.");
}
