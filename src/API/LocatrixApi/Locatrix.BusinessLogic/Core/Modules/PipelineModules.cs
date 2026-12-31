using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.BusinessLogic.Countries.RO.Sources.Afir;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anar;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ancpi;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anl;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anm;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anmcs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anofm;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anpis;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anrmpsg;
using Locatrix.BusinessLogic.Countries.RO.Sources.Apia;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cnair;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;
using Locatrix.BusinessLogic.Countries.RO.Sources.Drpciv;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.BusinessLogic.Countries.RO.Sources.EurostatLau;
using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;
using Locatrix.BusinessLogic.Countries.RO.Sources.Inp;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mf;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mj;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;
using Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mmuncii;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ms;
using Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;
using Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;
using Locatrix.BusinessLogic.Countries.RO.Sources.Seap;
using Locatrix.BusinessLogic.Countries.RO.Sources.Situr;
using Locatrix.BusinessLogic.Products.Checks;
using Locatrix.BusinessLogic.Products.CityDistances;
using Locatrix.BusinessLogic.Products.Clusters;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.BusinessLogic.Products.GapsSeries;
using Locatrix.BusinessLogic.Products.Knowledge;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.BusinessLogic.Products.Logos;
using Locatrix.BusinessLogic.Products.Peers;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.BusinessLogic.Products.PointCounts;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.BusinessLogic.Products.Relations;
using Locatrix.BusinessLogic.Products.SearchIndex;
using Locatrix.BusinessLogic.Products.Standouts;
using Locatrix.BusinessLogic.Products.TimetableStops;
using Locatrix.BusinessLogic.Products.Twins;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.BusinessLogic.Sources.Gtfs;
using Locatrix.BusinessLogic.Sources.NasaFirms;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.BusinessLogic.Sources.Usgs;
using Locatrix.BusinessLogic.Sources.Wikidata;

namespace Locatrix.BusinessLogic.Core.Modules;

/// <summary>
/// Every pipeline module (ADR-0059), one line per module, sorted by name: the one place that names them all. Adding a
/// source is adding its folder with a module class and a line here. This file is not part of any step's code hash
/// (<see cref="Pipeline.StepCode"/>): a new line changes which steps exist, not what an existing step publishes.
/// </summary>
public static class PipelineModules
{
    public static IReadOnlyList<IPipelineModule> All { get; } =
    [
        new AepModule(),
        new AfirModule(),
        new AnarModule(),
        new AncpiModule(),
        new AnlModule(),
        new AnmModule(),
        new AnmcsModule(),
        new AnofmModule(),
        new AnpisModule(),
        new AnpmModule(),
        new AnrmpsgModule(),
        new ApiaModule(),
        new CensusModule(),
        new CestrinModule(),
        new ChecksModule(),
        new CityDistancesModule(),
        new CkanModule(),
        new ClustersModule(),
        new CnairModule(),
        new CnasModule(),
        new ContentModule(),
        new DrpcivModule(),
        new EduModule(),
        new EurostatModule(),
        new EurostatLauModule(),
        new GapsSeriesModule(),
        new GiscoModule(),
        new GtfsModule(),
        new IgsuModule(),
        new InfoferModule(),
        new InpModule(),
        new KnowledgeModule(),
        new LinksModule(),
        new LocalBudgetsModule(),
        new LogosModule(),
        new MdlpaModule(),
        new MfModule(),
        new MipeModule(),
        new MjModule(),
        new MmapModule(),
        new MmapNoiseModule(),
        new MmunciiModule(),
        new MsModule(),
        new NasaFirmsModule(),
        new OnrcModule(),
        new OsmModule(),
        new OsmRailModule(),
        new ParliamentModule(),
        new PeersModule(),
        new PlacesModule(),
        new PointCountsModule(),
        new RatiosModule(),
        new RelationsModule(),
        new RomaniaModule(),
        new SeapModule(),
        new SearchIndexModule(),
        new SiturModule(),
        new StandoutsModule(),
        new TabularModule(),
        new TempoModule(),
        new TimetableStopsModule(),
        new TwinsModule(),
        new UsgsModule(),
        new WikidataModule(),
    ];

    /// <summary>
    /// The module that owns <paramref name="folder"/> (a '/'-separated folder under <c>Locatrix.BusinessLogic</c>): the
    /// one with the longest <see cref="IPipelineModule.Folder"/> equal to it or containing it; null outside every module.
    /// </summary>
    public static IPipelineModule? OwnerOf(string folder, IReadOnlyList<IPipelineModule> modules)
    {
        ArgumentNullException.ThrowIfNull(folder);
        ArgumentNullException.ThrowIfNull(modules);
        return modules
            .Where(m => folder == m.Folder || folder.StartsWith(m.Folder + "/", StringComparison.Ordinal))
            .MaxBy(m => m.Folder.Length);
    }

    /// <summary>The module that owns <paramref name="type"/>'s namespace (namespace = folder), or null.</summary>
    public static IPipelineModule? OwnerOf(Type type)
    {
        ArgumentNullException.ThrowIfNull(type);
        return FolderOf(type.Namespace) is { } folder ? OwnerOf(folder, All) : null;
    }

    /// <summary>
    /// The folder of a <c>Locatrix.BusinessLogic</c> namespace ("Locatrix.BusinessLogic.Sources.Osm" → "Sources/Osm"), or
    /// null for a namespace outside the project.
    /// </summary>
    public static string? FolderOf(string? ns)
    {
        const string Root = "Locatrix.BusinessLogic.";
        return ns is not null && ns.StartsWith(Root, StringComparison.Ordinal) ? ns[Root.Length..].Replace('.', '/') : null;
    }

    /// <summary>
    /// The module's folder and the folders of every module it uses, directly or through another (sorted): the code its
    /// steps run besides the shared code.
    /// </summary>
    public static IReadOnlyList<string> Closure(IPipelineModule module, IReadOnlyList<IPipelineModule> modules)
    {
        ArgumentNullException.ThrowIfNull(module);
        ArgumentNullException.ThrowIfNull(modules);
        var seen = new SortedSet<string>(StringComparer.Ordinal);
        var pending = new Stack<string>([module.Folder]);
        while (pending.TryPop(out var folder))
        {
            if (!seen.Add(folder))
            {
                continue;
            }

            var used = modules.FirstOrDefault(m => m.Folder == folder)
                ?? throw new InvalidOperationException($"Module {module.Name} uses {folder}, which is no module of the list.");
            foreach (var next in used.Uses)
            {
                pending.Push(next);
            }
        }

        return [.. seen];
    }

    /// <summary>
    /// Whether <paramref name="module"/> is a country pack (its folder is <c>Countries/&lt;CC&gt;</c>, ADR-0032): its own
    /// code and the modules it uses run in every step (geography, boundaries), so they are shared code.
    /// </summary>
    public static bool IsCountryPack(IPipelineModule module)
    {
        ArgumentNullException.ThrowIfNull(module);
        var parts = module.Folder.Split('/');
        return parts.Length == 2 && parts[0] == "Countries";
    }
}
