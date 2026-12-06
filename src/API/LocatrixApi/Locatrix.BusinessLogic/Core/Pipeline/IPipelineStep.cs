namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// One step of a build (ADR-0059): a dataset, an overlay, a boundary level, a country's place files, the checks, and so
/// on. The runner orders the steps by <see cref="Phase"/> and runs each; what every step shares (keep or run by its
/// fingerprint, a throw failing the step only, the report entry) is in <see cref="StepExecutor"/>.
/// </summary>
/// <remarks>
/// Steps made from builders and country packs are created by the runner; other steps (checks, links, representation,
/// timetables) are registered as <see cref="IPipelineStep"/> services.
/// </remarks>
public interface IPipelineStep
{
    /// <summary>The report step's id; <c>--only</c> accepts it, except for the geography and catalog-texts steps.</summary>
    string Id { get; }

    PipelinePhase Phase { get; }

    /// <summary>
    /// Whether the step has anything to build here (a country with a source, a declared check). An inactive step is not
    /// run, not reported and not accepted by <c>--only</c>.
    /// </summary>
    bool Active { get; }

    /// <summary>
    /// The step ids whose published files this step reads: it is rebuilt as a dependent when any of them is (ADR-0034).
    /// Null for a step that reads only its sources.
    /// </summary>
    /// <param name="steps">Every active step of the run, in run order.</param>
    IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps);

    /// <summary>Keeps or runs the step and records its report entry and published files in <paramref name="context"/>.</summary>
    Task ExecuteAsync(StepContext context, CancellationToken ct);
}
