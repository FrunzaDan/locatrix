using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic;

public static class BusinessLogicDependencyInjection
{
    /// <summary>
    /// The pipeline and every module's builders and steps. Needs the <c>Abstractions</c> implemented (DataAccess:
    /// <c>AddDataAccess()</c>). A new source, product or country is a module (ADR-0059): its folder, its module class and
    /// one line in <see cref="PipelineModules.All"/>; this file does not change.
    /// </summary>
    public static IServiceCollection AddBusinessLogic(this IServiceCollection services)
    {
        services.AddSingleton<ArtifactPublisher>();
        // Putting the pipeline together checks the modules' spec inputs (the ratio specs', ADR-0031 amendment) against every
        // builder's dataset and indicator ids, and every step that declares inputs the same way (the two-source checks, ADR-0042): a bad
        // input stops the build here, naming its file, before any download.
        services.AddSingleton(sp =>
        {
            var runner = ActivatorUtilities.CreateInstance<PipelineRunner>(sp);
            // Every dataset and overlay id is its country's and names one entry; former ids resolve to one (ADR-0063).
            runner.CheckIds();
            var buildable = runner.BuildableIndicators();
            foreach (var module in PipelineModules.All)
            {
                module.CheckInputs(DatasetSpecs.Embedded, buildable);
            }

            foreach (var step in sp.GetServices<IPipelineStep>().OfType<IInputCheckedStep>())
            {
                step.CheckInputs(buildable);
            }

            return runner;
        });
        services.AddSingleton<LowestLevelPlacing>();
        services.AddSingleton(TimeProvider.System);
        // Checks declared in spec files (ADR-0055): the pipeline runs them after each spec builder; failures are issues.
        services.AddSingleton(_ => SpecChecks.Embedded);

        // Datasets of a known kind are spec files, one builder per file (ADR-0031): Countries/<CC>/Specs/<category>/<id>.json.
        // Loading them checks every file, so a bad spec stops the build here, before any download. Each module adds the
        // builders of its own kinds' files (ADR-0060), its other builders and its steps; the runner orders steps by phase.
        var specs = DatasetSpecs.Embedded;
        foreach (var module in PipelineModules.All)
        {
            module.Register(services, specs);
        }

        return services;
    }
}
