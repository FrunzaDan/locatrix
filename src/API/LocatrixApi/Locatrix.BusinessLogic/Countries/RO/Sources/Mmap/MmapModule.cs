using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;

/// <summary>
/// The environment ministry (MMAP): the protected areas overlay and share per UAT.
/// </summary>
public sealed class MmapModule : IPipelineModule
{
    public string Name => "Mmap";

    public string Folder => "Countries/RO/Sources/Mmap";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, ProtectedAreaShareBuilder>();
        services.AddSingleton<IOverlayBuilder, ProtectedAreasOverlayBuilder>();
    }
}
