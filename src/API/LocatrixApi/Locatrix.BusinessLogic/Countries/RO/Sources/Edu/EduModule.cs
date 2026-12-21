using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// The Ministry of Education: the school network, exam results and teachers.
/// </summary>
public sealed class EduModule : IPipelineModule
{
    public string Name => "Edu";

    public string Folder => "Countries/RO/Sources/Edu";

    public IReadOnlyList<string> Uses { get; } = ["Countries/RO/Sources/Cnas"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, SchoolNetworkBuilder>();
        services.AddSingleton<IDatasetBuilder>(sp => ExamResultsBuilder.NationalEvaluation(sp.GetRequiredService<IRawStore>(), sp.GetService<IComputeCache>()));
        services.AddSingleton<IDatasetBuilder>(sp => ExamResultsBuilder.Baccalaureate(sp.GetRequiredService<IRawStore>(), sp.GetService<IComputeCache>()));
        services.AddSingleton<IDatasetBuilder, TeachersByGradeBuilder>();
    }
}
