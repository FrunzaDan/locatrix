using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>
/// The 2021 census (INS): census tables (spec kind), and the age, dwellings, building age and villages datasets; education also from the 2011 census.
/// </summary>
public sealed class CensusModule : IPipelineModule
{
    public string Name => "Census";

    public string Folder => "Countries/RO/Sources/Ins/Census";

    public IReadOnlyList<string> Uses { get; } = [];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new CensusTableKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
        services.AddSingleton<IDatasetBuilder, CensusAgeBuilder>();
        services.AddSingleton<IDatasetBuilder, CensusDwellingsBuilder>();
        services.AddSingleton<IDatasetBuilder, CensusBuildingAgeBuilder>();
        services.AddSingleton<IDatasetBuilder, CensusEducationBuilder>();
        services.AddSingleton<IDatasetBuilder, CensusVillagesBuilder>();
    }
}
