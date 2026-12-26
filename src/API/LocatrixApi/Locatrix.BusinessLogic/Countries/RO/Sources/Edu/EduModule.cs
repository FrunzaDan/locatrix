using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// The Ministry of Education: the school network, its schools on the map, exam results and teachers.
/// </summary>
public sealed class EduModule : IPipelineModule
{
    public string Name => "Edu";

    public string Folder => "Countries/RO/Sources/Edu";

    public IReadOnlyList<string> Uses { get; } = ["Countries/RO/Sources/Cnas", "Sources/Gisco", "Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, SchoolNetworkBuilder>();
        services.AddSingleton<IDatasetBuilder, SchoolClassesBuilder>();
        services.AddSingleton<IDatasetBuilder>(sp => ExamResultsBuilder.NationalEvaluation(sp.GetRequiredService<IRawStore>(), sp.GetService<IComputeCache>()));
        services.AddSingleton<IDatasetBuilder>(sp => ExamResultsBuilder.Baccalaureate(sp.GetRequiredService<IRawStore>(), sp.GetService<IComputeCache>()));
        services.AddSingleton<IDatasetBuilder, TeachersByGradeBuilder>();
        foreach (var layer in SchoolSitesOverlayBuilder.Layers)
        {
            services.AddSingleton<IOverlayBuilder>(sp => new SchoolSitesOverlayBuilder(layer, sp.GetRequiredService<LowestLevelPlacing>()));
        }
    }
}
