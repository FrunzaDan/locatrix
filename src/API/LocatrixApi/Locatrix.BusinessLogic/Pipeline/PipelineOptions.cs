namespace Locatrix.BusinessLogic.Pipeline;

/// <param name="OnlyIds">
/// Build only these datasets, overlays and boundary steps (and, by default, the derived datasets that read any of them);
/// null builds everything. Building several ids in one run shares per-process caches, such as the flood analysis behind
/// both flood artifacts (ADR-0017).
/// </param>
public sealed record PipelineOptions(IReadOnlySet<string>? OnlyIds)
{
    /// <summary>Also rebuild the derived datasets that read a rebuilt dataset, transitively (default; ADR-0034).</summary>
    public bool WithDependents { get; init; } = true;

    /// <summary><c>--changed</c> or <c>--changed=strict</c>: build only the steps whose sources changed (ADR-0034).</summary>
    public ChangedMode Changed { get; init; } = ChangedMode.Off;

    /// <summary>Only say what would be built (and, with <c>--changed</c>, what the sources say); write nothing.</summary>
    public bool DryRun { get; init; }

    /// <summary>
    /// <c>--force</c>: run every selected step, boundaries included, even when its fingerprint is unchanged (ADR-0038).
    /// Without it a step whose code, spec, geography, input datasets and source files are unchanged keeps its files.
    /// </summary>
    public bool Force { get; init; }

    /// <summary>
    /// Whether a selected step may be kept by its fingerprint (ADR-0038): never with <c>--force</c>; never for an id asked
    /// for by name (<c>--only</c>) or found changed (<c>--changed</c>), which always run; otherwise (a plain build, and the
    /// dependents those runs add) yes.
    /// </summary>
    public bool MayKeep(StepSelection selection, string stepId)
    {
        ArgumentNullException.ThrowIfNull(selection);
        return !Force && selection.Requested?.Contains(stepId) != true;
    }

    /// <summary>Whether a dataset or overlay id was asked for (dependents are added by <see cref="StepSelection"/>).</summary>
    public bool Includes(string id) => OnlyIds is null || OnlyIds.Contains(id);

    /// <summary>
    /// Reads <c>--only a,b --only c</c> from the command line: {a, b, c}; without <c>--only</c>, everything. Also
    /// <c>--no-dependents</c> (<c>--with-dependents</c> is the default), <c>--changed[=strict]</c>, <c>--force</c> and <c>--dry-run</c>.
    /// </summary>
    public static PipelineOptions FromArgs(IReadOnlyList<string> args)
    {
        ArgumentNullException.ThrowIfNull(args);
        HashSet<string>? ids = null;
        var withDependents = true;
        var changed = ChangedMode.Off;
        for (var i = 0; i < args.Count; i++)
        {
            switch (args[i])
            {
                case "--only":
                    ids ??= new HashSet<string>(StringComparer.Ordinal);
                    if (i + 1 < args.Count)
                    {
                        ids.UnionWith(args[i + 1].Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
                    }

                    break;
                case "--no-dependents":
                    withDependents = false;
                    break;
                case "--with-dependents":
                    withDependents = true;
                    break;
                case "--changed":
                    changed = ChangedMode.UnknownRuns;
                    break;
                case "--changed=strict":
                    changed = ChangedMode.Strict;
                    break;
            }
        }

        return new PipelineOptions(ids)
        {
            WithDependents = withDependents,
            Changed = changed,
            DryRun = args.Contains("--dry-run"),
            Force = args.Contains("--force"),
        };
    }
}
