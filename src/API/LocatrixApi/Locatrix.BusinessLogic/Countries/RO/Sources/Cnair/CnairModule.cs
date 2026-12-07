using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cnair;

/// <summary>
/// The main roads of the strategic noise maps (CNAIR S.A., Timiș and Bihor county councils, Voluntari; published by the
/// environment ministry): the main-roads line overlay.
/// </summary>
public sealed class CnairModule : IPipelineModule
{
    public string Name => "Cnair";

    public string Folder => "Countries/RO/Sources/Cnair";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs) =>
        services.AddSingleton<IOverlayBuilder, MainRoadsOverlayBuilder>();
}
