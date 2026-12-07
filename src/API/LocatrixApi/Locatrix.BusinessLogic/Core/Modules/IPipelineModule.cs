using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Core.Modules;

/// <summary>
/// One pipeline module (ADR-0059): a folder of <c>Locatrix.BusinessLogic</c> holding one provider, one product or one
/// country pack, with its builders, sources, steps and spec kinds. Listed once in <see cref="PipelineModules.All"/>; the
/// DI file calls <see cref="Register"/> for each. A step's code hash covers the shared code, its module's folder and the
/// folders the module <see cref="Uses"/> (<see cref="Pipeline.StepCode"/>), so editing a module rebuilds its steps only.
/// </summary>
public interface IPipelineModule
{
    /// <summary>The module's name, its class name without "Module" (such as "Aep" or "Census").</summary>
    string Name { get; }

    /// <summary>
    /// The module's folder under <c>Locatrix.BusinessLogic</c>, '/'-separated, equal to its namespace (such as
    /// "Countries/RO/Sources/Aep"). The module owns the files in it and its subfolders, except those of a module nested
    /// inside it (<c>Mdlpa/LocalBudgets</c> in <c>Mdlpa</c>).
    /// </summary>
    string Folder { get; }

    /// <summary>
    /// The folders of the other modules whose code this module's steps run (a helper, a client, a shared source), such
    /// as a share builder that reads another publisher's areas. Kept minimal and true: a missing entry lets a step be
    /// kept although code it runs changed; <c>ModuleBoundaryTests</c> checks the namespaces a module's files use.
    /// </summary>
    IReadOnlyList<string> Uses { get; }

    /// <summary>The spec kinds this module defines (ADR-0060); <see cref="SpecKindRegistry.All"/> is theirs, sorted.</summary>
    IReadOnlyList<ISpecKind> Kinds => [];

    /// <summary>
    /// Adds the module's services: the builders of its kinds' spec files (<see cref="SpecKindRegistry.AddBuilders"/>),
    /// its other dataset and overlay builders, its shared sources and its own pipeline steps.
    /// </summary>
    /// <param name="specs">Every embedded spec file, already loaded and checked.</param>
    void Register(IServiceCollection services, DatasetSpecs specs);

    /// <summary>
    /// Checks the module's spec files against what the pipeline can build, when the pipeline is put together (the DI
    /// file, before any download): a ratio input no builder publishes throws <see cref="InvalidDataException"/> naming
    /// its file, so the CLI stops with exit 2. Nothing by default.
    /// </summary>
    /// <param name="specs">Every embedded spec file, already loaded and checked.</param>
    /// <param name="buildable">Dataset id → the indicator ids its builder can publish (<see cref="Pipeline.PipelineRunner.BuildableIndicators"/>).</param>
    void CheckInputs(DatasetSpecs specs, IReadOnlyDictionary<string, IReadOnlyCollection<string>> buildable)
    {
    }

    /// <summary>
    /// The sources the module declares in its spec files rather than in <c>*.source.json</c> files (the static GTFS
    /// feeds, each with its licence): <see cref="Sources.SourceRegistry.All"/> lists them after the files'. None by default.
    /// </summary>
    IReadOnlyList<SourceInfo> SpecSources(DatasetSpecs specs) => [];
}
