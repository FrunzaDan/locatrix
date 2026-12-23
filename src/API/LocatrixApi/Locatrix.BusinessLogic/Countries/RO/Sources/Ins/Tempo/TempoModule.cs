using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// INS TEMPO: the county and locality tables (spec kinds) and the UAT population datasets.
/// </summary>
public sealed class TempoModule : IPipelineModule
{
    public string Name => "Tempo";

    public string Folder => "Countries/RO/Sources/Ins/Tempo";

    public IReadOnlyList<string> Uses { get; } = [];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new TempoCountyKind(), new TempoLocalityKind(), new TempoNationalKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<TempoClient>();
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
        services.AddSingleton<IFacilityRegister>(sp => new TempoHospitalRegister(sp.GetRequiredService<TempoClient>(), specs));
        services.AddSingleton<IDatasetBuilder, TempoUatPopulationBuilder>();
        services.AddSingleton<IDatasetBuilder>(sp => TempoUatPopulationAgeBuilder.AgeGroupsBothSexes(sp.GetRequiredService<TempoClient>()));
    }
}
