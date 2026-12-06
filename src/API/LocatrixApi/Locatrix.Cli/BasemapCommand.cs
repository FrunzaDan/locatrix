using System.Globalization;
using Locatrix.BusinessLogic;
using Locatrix.BusinessLogic.Basemap;
using Locatrix.DataAccess;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Remote;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Locatrix.Cli;

/// <summary>
/// <c>locatrix basemap</c>: the self-hosted basemap (ADR-0019). Separate from <c>build</c>: it is not a published
/// artifact, it is large (about 1 GB) and it goes to a git-ignored folder served next to the app.
/// </summary>
internal static class BasemapCommand
{
    public const string Usage = """
        Usage: locatrix basemap [options]

          --country <code>   Region setting to use (default RO)
          --maxzoom <z>      Highest zoom to copy (default 15: the Detailed view's 3D buildings need it)
          --bbox <w,s,e,n>   Override the region's box (degrees)
          --no-clip          Keep the whole box at every zoom (default: from zoom 10, only within 25 km of the country)
          --build <yyyymmdd> Protomaps build to copy (default: the latest listed)
          --assets-ref <sha> basemaps-assets commit for fonts and sprites
          --skip-archive     Only fetch fonts and sprites
          --skip-assets      Only extract the archive
          --dry-run          Plan the extract (sizes per zoom) without downloading tiles
          --out <dir>        Output directory (default: <repo>/data/basemap)
          --data <dir>       Published data, for the country outline (default: <repo>/src/UI/public/data)
        """;

    public static async Task<int> RunAsync(string[] args, string repoRoot)
    {
        if (args.Contains("-h") || args.Contains("--help"))
        {
            Console.WriteLine(Usage);
            return 0;
        }

        string? Option(string name)
        {
            var i = Array.IndexOf(args, name);
            return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
        }

        var options = new BasemapOptions(
            OutDir: Path.GetFullPath(Option("--out") ?? Path.Combine(repoRoot, "data", "basemap")),
            CountryCode: Option("--country") ?? "RO",
            Box: Option("--bbox") is { } box ? GeoBox.Parse(box) : null,
            MaxZoom: Option("--maxzoom") is { } z ? int.Parse(z, CultureInfo.InvariantCulture) : 15,
            Clip: !args.Contains("--no-clip"),
            Build: Option("--build"),
            AssetsRef: Option("--assets-ref") ?? BasemapAssets.DefaultRef,
            SkipArchive: args.Contains("--skip-archive"),
            SkipAssets: args.Contains("--skip-assets"),
            DryRun: args.Contains("--dry-run"));
        var dataDir = Path.GetFullPath(Option("--data") ?? Path.Combine(repoRoot, "src", "UI", "public", "data"));

        var builder = Host.CreateApplicationBuilder();
        builder.Logging.ClearProviders();
        builder.Logging.AddSimpleConsole(o =>
        {
            o.SingleLine = true;
            o.TimestampFormat = "HH:mm:ss ";
        });
        builder.Logging.AddFilter("System.Net.Http", LogLevel.Warning);
        builder.Services
            .AddDataAccess(
                new RawStoreOptions { Directory = Path.Combine(repoRoot, "data", "raw") },
                new ArtifactStoreOptions { Directory = dataDir })
            .AddRemoteFiles()
            .AddBusinessLogic(); // the country packs: each one's basemap region

        using var host = builder.Build();
        using var cts = new CancellationTokenSource();
        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            cts.Cancel();
        };

        var logger = host.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Locatrix.Basemap");
        logger.LogInformation("Output: {Out}", options.OutDir);
        try
        {
            return await ActivatorUtilities.CreateInstance<BasemapExtract>(host.Services).RunAsync(options, cts.Token);
        }
        catch (OperationCanceledException) when (cts.IsCancellationRequested)
        {
            logger.LogWarning("Cancelled. Run the same command again to resume the partial archive.");
            return 130;
        }
        catch (Exception error) when (error is InvalidDataException or IOException or HttpRequestException or ArgumentException or InvalidOperationException
                                          or Locatrix.BusinessLogic.Core.Abstractions.SourceUnavailableException)
        {
            logger.LogError("Basemap failed: {Message}. Nothing was written under the final name; run again to resume.", error.Message);
            return 1;
        }
    }
}
