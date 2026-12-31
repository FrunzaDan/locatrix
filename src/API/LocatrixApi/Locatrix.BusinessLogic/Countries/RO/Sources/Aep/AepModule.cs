using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// The Permanent Electoral Authority (AEP): turnout, votes per candidate or party and voters by age and sex per
/// election, the councils' votes and seats, and the mayors' parties.
/// </summary>
public sealed class AepModule : IPipelineModule
{
    public string Name => "Aep";

    public string Folder => "Countries/RO/Sources/Aep";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        foreach (var electionType in AepElections.Turnout.Keys)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new AepTurnoutBuilder(electionType));
        }

        foreach (var electionType in AepVoteElections.Files.Keys)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new AepVoteChoiceBuilder(electionType));
        }

        foreach (var council in AepCouncilElections.Files.Keys)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new AepCouncilBuilder(council));
        }

        services.AddSingleton<IDatasetBuilder, AepMayorPartyBuilder>();
        services.AddSingleton<IDatasetBuilder, AepMayorMajorityBuilder>();
        services.AddSingleton<IDatasetBuilder, AepMayorCountyCouncilBuilder>();
        services.AddSingleton<IDerivedDatasetBuilder, AepMayorContinuityBuilder>();
        foreach (var electionType in AepElections.AgeSex.Keys)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new AepVotersAgeSexBuilder(electionType));
        }
    }
}
