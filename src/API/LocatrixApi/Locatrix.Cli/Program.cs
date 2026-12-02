using System.Text;
using Locatrix.BusinessLogic;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.DataAccess;
using Locatrix.DataAccess.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

// Locatrix data pipeline.
// Composition root: BusinessLogic (pipeline and builders) plus DataAccess (download cache, publish folder).
//   dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build [--refresh] [--only <datasetId>] [--out <dir>] [--raw <dir>]

Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

if (args.Length == 0 || args[0] is "-h" or "--help" || args[0] != "build")
{
    Console.WriteLine("""
        Locatrix data pipeline

        Usage: locatrix build [options]

          --refresh          Ignore the raw download cache and fetch every source again
          --only <id>        Build a single dataset (and the derived datasets that use it) or a single
                             overlay; everything else keeps its published version
          --out <dir>        Output directory   (default: <repo>/src/UI/public/data)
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
var outDir = Path.GetFullPath(Option("--out") ?? Path.Combine(repoRoot, "src", "UI", "public", "data"));
var rawDir = Path.GetFullPath(Option("--raw") ?? Path.Combine(repoRoot, "data", "raw"));

var builder = Host.CreateApplicationBuilder();
builder.Logging.ClearProviders();
builder.Logging.AddSimpleConsole(o =>
{
    o.SingleLine = true;
    o.TimestampFormat = "HH:mm:ss ";
});
builder.Logging.AddFilter("System.Net.Http", LogLevel.Warning);

builder.Services
    .AddBusinessLogic()
    .AddDataAccess(
        new RawStoreOptions { Directory = rawDir, Refresh = args.Contains("--refresh") },
        new ArtifactStoreOptions { Directory = outDir });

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
return await runner.RunAsync(new PipelineOptions(Option("--only")), cts.Token);

static string FindRepoRoot(string start)
{
    for (var dir = new DirectoryInfo(start); dir is not null; dir = dir.Parent)
    {
        if (Directory.Exists(Path.Combine(dir.FullName, "src", "API")) && Directory.Exists(Path.Combine(dir.FullName, "src", "UI")))
        {
            return dir.FullName;
        }
    }

    throw new InvalidOperationException("Repository root not found (expected 'src/API' and 'src/UI' folders). Use --out and --raw.");
}
