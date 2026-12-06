using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anm.RoAdapt;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm;

/// <summary>
/// The National Meteorological Administration (ANM): the RoAdapt climate projections (spec kind) and the weather stations overlay.
/// </summary>
public sealed class AnmModule : IPipelineModule
{
    public string Name => "Anm";

    public string Folder => "Countries/RO/Sources/Anm";

    public IReadOnlyList<string> Uses { get; } = ["Countries/RO/Sources/Cnas", "Sources/Osm"];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new RoAdaptClimateKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
        services.AddSingleton<IOverlayBuilder, WeatherStationsOverlayBuilder>();
    }
}
