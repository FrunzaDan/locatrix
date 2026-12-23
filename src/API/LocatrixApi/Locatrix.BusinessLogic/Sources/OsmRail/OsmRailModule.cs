using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.OsmRail;

/// <summary>The railways of OpenStreetMap as a graph and the routes along them (ADR-0110), for a country's timetable module.</summary>
public sealed class OsmRailModule : IPipelineModule
{
    public string Name => "OsmRail";

    public string Folder => "Sources/OsmRail";

    public IReadOnlyList<string> Uses { get; } = ["Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs) => services.AddSingleton<OsmRailSource>();
}
