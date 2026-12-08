using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>
/// Static GTFS feeds (spec kind); stops are placed in the lowest-level areas by Core's LowestLevelPlacing. The
/// <c>transit</c> step (<see cref="TransitStep"/>, ADR-0074) publishes the same feeds' scheduled trips.
/// </summary>
public sealed class GtfsModule : IPipelineModule
{
    public string Name => "Gtfs";

    public string Folder => "Sources/Gtfs";

    public IReadOnlyList<string> Uses { get; } = [];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new GtfsStaticKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
        services.AddSingleton<IPipelineStep>(sp => new TransitStep(sp.GetRequiredService<IArtifactStore>(), TransitStep.FeedsOf(specs)));
    }

    /// <summary>Each feed's source, declared with its licence in the <c>gtfs-static</c> spec files (<see cref="GtfsFeedSources"/>).</summary>
    public IReadOnlyList<SourceInfo> SpecSources(DatasetSpecs specs) => GtfsFeedSources.Of(specs);
}
