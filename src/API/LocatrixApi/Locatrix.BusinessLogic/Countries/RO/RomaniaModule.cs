using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO;

/// <summary>
/// Romania's country pack (ADR-0032): its geography, boundary levels and catalog content. Its own code (this folder's
/// files, <c>Geography/</c>, <c>Text/</c>) and the modules it uses run in every step, so they are part of every step's
/// code hash; its publishers are modules of their own under <c>Sources/</c>.
/// </summary>
public sealed class RomaniaModule : IPipelineModule
{
    public string Name => "Romania";

    public string Folder => "Countries/RO";

    public IReadOnlyList<string> Uses { get; } = ["Sources/Ckan"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<CountyBoundaryBuilder>();
        services.AddSingleton<RegionBoundaryBuilder>();
        services.AddSingleton<UatBoundaryBuilder>();
        services.AddSingleton<ICountryPack, RomaniaPack>();
    }
}
