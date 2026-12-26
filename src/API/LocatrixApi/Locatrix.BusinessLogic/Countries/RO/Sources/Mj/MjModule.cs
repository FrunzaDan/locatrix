using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mj;

/// <summary>The Ministry of Justice: associations and foundations on its national register, per UAT.</summary>
public sealed class MjModule : IPipelineModule
{
    public string Name => "Mj";

    public string Folder => "Countries/RO/Sources/Mj";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs) =>
        services.AddSingleton<IDatasetBuilder, AssociationsBuilder>();
}
