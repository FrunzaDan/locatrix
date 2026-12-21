using System.Text;
using Locatrix.BusinessLogic;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.DataAccess;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Remote;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

// Locatrix data pipeline.
// Composition root: BusinessLogic (pipeline and builders) plus DataAccess (download cache, publish folder).
//   dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build [--refresh] [--only <id>[,<id>...]] [--no-dependents]
//       [--changed[=strict]] [--force] [--keep <id>[,<id>...]] [--dry-run] [--out <dir>] [--raw <dir>]   (ADR-0034, ADR-0038, ADR-0071)
//   dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- basemap [--maxzoom 15] [--bbox w,s,e,n] [--dry-run] (BasemapCommand.cs)
//   dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema [--check]   (ADR-0033, Schema/SchemaCommand.cs)

Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

if (args.Length > 0 && args[0] == "basemap")
{
    return await Locatrix.Cli.BasemapCommand.RunAsync(args[1..], FindRepoRoot(Directory.GetCurrentDirectory()));
}

// locatrix schema [--check]: the published artifacts' JSON Schemas in <repo>/schema (ADR-0033, Schema/SchemaCommand.cs).
if (args.Length > 0 && args[0] == "schema")
{
    return Locatrix.Cli.Schema.SchemaCommand.Run(args[1..], FindRepoRoot(Directory.GetCurrentDirectory()));
}

if (args.Length == 0 || args[0] is "-h" or "--help" || args[0] != "build")
{
    Console.WriteLine("""
        Locatrix data pipeline

        Usage: locatrix build [options]
               locatrix basemap [options]   (self-hosted basemap; see "basemap --help")
               locatrix schema [--check]    (artifact JSON Schemas in <repo>/schema; --check only compares)

          (no option)        Build everything, but keep the published files of every step whose code,
                             spec, geography, input datasets and cached source files are unchanged
                             since its last build ("kept"; ADR-0038) and whose published files are
                             all there with the SHA-256 they were published with
          --force            Run every step, even an unchanged one
          --refresh          Ignore the raw download cache and fetch every source again (and compute
                             the flood analysis and the climate reduction again)
          --only <ids>       Build only these datasets, overlays or boundary steps (comma-separated, or
                             --only repeated), plus the derived datasets that read them, directly or
                             through another one; everything else keeps its published version.
                             Unknown ids stop the build (exit code 2). The ids named always run,
                             a boundary step id (boundaries-lau) too; the dependents run when their
                             inputs changed
          --no-dependents    With --only: do not rebuild the derived datasets that read the ids
                             (--with-dependents, the default, does)
          --changed          Ask the sources of every dataset, every overlay, the city transit and the rail
                             timetables for their own "last modified" (CKAN, Eurostat, INS TEMPO, HTTP
                             Last-Modified) and build only the ones that changed since their last build,
                             or that cannot be dated; steps whose sources are not asked (representation,
                             logos) are named with the command that refreshes them; also every
                             step whose code changed since its last build, as a plain build would
                             (--dry-run prints each with its module)
          --changed=strict   The same, but a step whose sources cannot be checked is not built
          --keep <ids>       Keep these steps' published files whatever changed (code, spec, source
                             files), for local work such as skipping the flood analysis; each gets the
                             warning build.kept-by-request and the steps that read it see it unchanged.
                             Not with --force, nor for an id also given to --only; a data release
                             (tools/data/pack.sh) refuses a report holding such a step
          --dry-run          Say what would be built (with --changed: what each source says), how many
                             steps a plain build would rerun for changed code, and whether the cached
                             analyses (the flood analysis) are there for this code; write nothing
          --out <dir>        Output directory   (default: <repo>/src/UI/public/data)
          --raw <dir>        Raw cache directory (default: <repo>/data/raw)
        """);
    return args.Length == 0 || args[0] is "-h" or "--help" ? 0 : 2;
}

// Every option is checked before anything runs: a mistyped one (--dryrun) or one missing its value (--out last) stops with
// exit 2 instead of running a real build into the published data.
PipelineOptions options;
try
{
    options = PipelineOptions.FromArgs(args);
}
catch (InvalidDataException ex)
{
    await Console.Error.WriteLineAsync($"Locatrix: {ex.Message}");
    return 2;
}

// --out and --raw were checked by FromArgs: when present, they have a value.
string? Option(string name)
{
    var i = Array.IndexOf(args, name);
    return i >= 0 ? args[i + 1] : null;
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

// Registration loads the dataset spec files (ADR-0031); a malformed one, or a definition error found when the pipeline is
// put together, is the user's to fix: say what is wrong and stop like an unknown --only id (exit 2), with no stack trace.
IHost host;
PipelineRunner runner;
try
{
    builder.Services
        .AddBusinessLogic()
        .AddDataAccess(
            new RawStoreOptions { Directory = rawDir, Refresh = args.Contains("--refresh") },
            new ArtifactStoreOptions { Directory = outDir })
        .AddRemoteFiles(); // the source probes of --changed

    host = builder.Build();
    runner = host.Services.GetRequiredService<PipelineRunner>();
}
catch (InvalidDataException ex)
{
    await Console.Error.WriteLineAsync($"Locatrix: {ex.Message}");
    return 2;
}

using var hostScope = host;
var logger = host.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Locatrix");
logger.LogInformation("Output: {Out}  Raw cache: {Raw}", outDir, rawDir);

using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) =>
{
    e.Cancel = true;
    cts.Cancel();
};

return await runner.RunAsync(options, cts.Token);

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
