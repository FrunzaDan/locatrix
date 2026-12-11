using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anmcs;

/// <summary>
/// The hospital accreditation authority (ANMCS): accredited hospitals per county.
/// </summary>
public sealed class AnmcsModule : IPipelineModule
{
    public string Name => "Anmcs";

    public string Folder => "Countries/RO/Sources/Anmcs";

    public IReadOnlyList<string> Uses { get; } = ["Countries/RO/Sources/Cnas"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, AnmcsAccreditationBuilder>();
    }
}
