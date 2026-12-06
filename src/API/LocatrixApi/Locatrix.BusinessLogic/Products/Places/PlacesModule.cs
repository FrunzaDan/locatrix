using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// The place files (ADR-0037), written by the places step of each country pack.
/// </summary>
public sealed class PlacesModule : IPipelineModule
{
    public string Name => "Places";

    public string Folder => "Products/Places";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<PlaceFilesBuilder>();
    }
}
