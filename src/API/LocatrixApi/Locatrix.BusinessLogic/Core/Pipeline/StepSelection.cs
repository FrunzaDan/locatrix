using Locatrix.BusinessLogic.Products.Ratios;
namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// Which datasets and overlays a run builds (ADR-0034): the ids asked for, plus the derived datasets that read any of
/// them, directly or through another derived dataset (dependents), unless <c>--no-dependents</c>. Dependencies are the
/// steps' <see cref="IPipelineStep.DependsOn"/> (for derived datasets, their builders' <see cref="IDerivedDatasetBuilder.InputDatasetIds"/>).
/// </summary>
/// <param name="Requested">The ids asked for; null builds everything.</param>
/// <param name="Dependents">Derived datasets added because they read a selected dataset, in build order.</param>
/// <param name="NotRebuilt">Derived datasets that read a selected dataset but were left out (<c>--no-dependents</c>).</param>
public sealed record StepSelection(IReadOnlySet<string>? Requested, IReadOnlyList<string> Dependents, IReadOnlyList<string> NotRebuilt)
{
    public static StepSelection Everything { get; } = new(null, [], []);

    /// <summary>Whether a dataset or overlay id is built in this run.</summary>
    public bool Includes(string id) => Requested is null || Requested.Contains(id) || Dependents.Contains(id, StringComparer.Ordinal);

    /// <param name="dependents">
    /// The steps that read other steps' files, in run order (derived datasets in build order, then the place files and the
    /// steps after them): one pass finds the transitive dependents, since every input comes before its readers.
    /// </param>
    public static StepSelection Resolve(IReadOnlySet<string>? requested, bool withDependents, IEnumerable<DependentStep> dependents)
    {
        ArgumentNullException.ThrowIfNull(dependents);
        if (requested is null)
        {
            return Everything;
        }

        var selected = new HashSet<string>(requested, StringComparer.Ordinal);
        var added = new List<string>();
        foreach (var step in dependents)
        {
            if (!selected.Contains(step.Id) && step.InputIds.Any(selected.Contains))
            {
                selected.Add(step.Id);
                added.Add(step.Id);
            }
        }

        return withDependents ? new StepSelection(requested, added, []) : new StepSelection(requested, [], added);
    }

    /// <summary>
    /// The derived builders with every derived input before the builders that read it (otherwise in registration order),
    /// so a ratio of a ratio reads this build's version. A cycle is a definition error and stops the build.
    /// </summary>
    public static IReadOnlyList<IDerivedDatasetBuilder> InBuildOrder(IEnumerable<IDerivedDatasetBuilder> derived)
    {
        ArgumentNullException.ThrowIfNull(derived);
        var pending = derived.ToList();
        var derivedIds = pending.Select(b => b.DatasetId).ToHashSet(StringComparer.Ordinal);
        var done = new HashSet<string>(StringComparer.Ordinal);
        var ordered = new List<IDerivedDatasetBuilder>(pending.Count);
        while (pending.Count > 0)
        {
            var ready = pending.FirstOrDefault(b => b.InputDatasetIds.All(id => !derivedIds.Contains(id) || done.Contains(id) || id == b.DatasetId))
                ?? throw new InvalidDataException(
                    $"Derived datasets read each other in a cycle: {string.Join(", ", pending.Select(b => b.DatasetId))}.");
            ordered.Add(ready);
            done.Add(ready.DatasetId);
            pending.Remove(ready);
        }

        return ordered;
    }
}

/// <summary>
/// A step that reads other steps' files, such as a derived dataset or the place files (ADR-0037): it is rebuilt as a
/// dependent when any of <paramref name="InputIds"/> is.
/// </summary>
public sealed record DependentStep(string Id, IReadOnlySet<string> InputIds);
