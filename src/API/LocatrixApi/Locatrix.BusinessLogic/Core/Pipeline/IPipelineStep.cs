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

    /// <summary>
    /// The code hash the step records in its fingerprint (<see cref="StepCode.HashOf"/> of the type it hashes), so
    /// <c>build --changed</c> can select a step whose code changed without running it (ADR-0038, 2026-12-14 amendment).
    /// By default the step's own type's module; a step made from a builder gives its builder's; null for a step not kept
    /// by its fingerprint (the geography, the boundary levels, the catalog texts).
    /// </summary>
    string? CodeHash => StepCode.HashOf(GetType());

    /// <summary>
    /// Whether <c>build --changed</c> asks the step's recorded sources for their dates and runs it when one changed
    /// (<see cref="SourceFreshness"/>): the datasets, the overlays and the steps whose source files carry dates.
    /// </summary>
    bool ChecksSources => false;

    /// <summary>
    /// Why <c>build --changed</c> does not look for new data for a step that reads sources (nothing dates them, and
    /// reading them again would cost their servers too much), in a sentence. The check reports it with the command that
    /// refreshes the step (<see cref="FreshnessPlan.WithNotChecked"/>) instead of skipping the step silently. Null for a
    /// step that is checked or reads only what the build published.
    /// </summary>
    string? NotChecked => null;

    /// <summary>Keeps or runs the step and records its report entry and published files in <paramref name="context"/>.</summary>
    Task ExecuteAsync(StepContext context, CancellationToken ct);
}
