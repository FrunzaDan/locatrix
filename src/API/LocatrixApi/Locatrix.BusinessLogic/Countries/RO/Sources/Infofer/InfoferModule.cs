using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// The railways (Infofer): stations per UAT, the stations overlay and the scheduled trains step (ADR-0051).
/// </summary>
public sealed class InfoferModule : IPipelineModule
{
    public string Name => "Infofer";

    public string Folder => "Countries/RO/Sources/Infofer";

    public IReadOnlyList<string> Uses { get; } = ["Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, RailPerUatBuilder>();
        services.AddSingleton<IOverlayBuilder, RailStationsOverlayBuilder>();
        services.AddSingleton<ITimetableSource, RailTimetableSource>();
        services.AddSingleton<TimetablesStep>();
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<TimetablesStep>());
    }
}
