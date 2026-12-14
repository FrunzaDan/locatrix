using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.TimetableStops;

/// <summary>
/// Which places hold a timetable stop (rail stations, city transit stops): one step over the files the timetable steps
/// published, so the web app offers departures only where a stop exists.
/// </summary>
public sealed class TimetableStopsModule : IPipelineModule
{
    public string Name => "TimetableStops";

    public string Folder => "Products/TimetableStops";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        // The steps are resolved when the step runs (it is one of them), to find the timetable steps' files.
        services.AddSingleton<IPipelineStep>(sp => new TimetableStopsStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetServices<ICountryPack>(), sp.GetRequiredService<LowestLevelPlacing>(),
            sp.GetServices<IPipelineStep>));
    }
}
