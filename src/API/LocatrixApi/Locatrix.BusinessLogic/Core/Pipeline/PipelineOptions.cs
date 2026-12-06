namespace Locatrix.BusinessLogic.Core.Pipeline;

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
    /// <c>--refresh</c>, <c>--out &lt;dir&gt;</c> and <c>--raw &lt;dir&gt;</c> are read by the CLI. Anything else (a mistyped
    /// option, a stray word) and an option missing its value (<c>--out</c> last, or followed by another option) throw
    /// <see cref="InvalidDataException"/>: a typo must not run a real build into the published data.
    /// </summary>
    public static PipelineOptions FromArgs(IReadOnlyList<string> args)
    {
        ArgumentNullException.ThrowIfNull(args);
        HashSet<string>? ids = null;
        var withDependents = true;
        var changed = ChangedMode.Off;
        var dryRun = false;
        var force = false;
        for (var i = args.Count > 0 && args[0] == "build" ? 1 : 0; i < args.Count; i++)
        {
            switch (args[i])
            {
                case "--only":
                    ids ??= new HashSet<string>(StringComparer.Ordinal);
                    ids.UnionWith(ValueOf(args, i++).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
                    break;
                case "--out" or "--raw":
                    ValueOf(args, i++);
                    break;
                case "--refresh":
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
                case "--dry-run":
                    dryRun = true;
                    break;
                case "--force":
                    force = true;
                    break;
                default:
                    throw new InvalidDataException(
                        $"Unknown build option '{args[i]}'. Options: --only <ids>, --no-dependents, --with-dependents, " +
                        "--changed[=strict], --force, --dry-run, --refresh, --out <dir>, --raw <dir> (see 'locatrix --help').");
            }
        }

        return new PipelineOptions(ids)
        {
            WithDependents = withDependents,
            Changed = changed,
            DryRun = dryRun,
            Force = force,
        };
    }

    /// <summary>The value after the option at <paramref name="index"/>; missing (last, or another option) throws.</summary>
    private static string ValueOf(IReadOnlyList<string> args, int index) =>
        index + 1 < args.Count && !args[index + 1].StartsWith("--", StringComparison.Ordinal)
            ? args[index + 1]
            : throw new InvalidDataException($"The build option '{args[index]}' needs a value.");
}
