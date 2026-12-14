using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// The code part of <c>build --changed</c> (ADR-0038, 2026-12-14 amendment; owner question 1 of the plan of 2026-12-14b):
/// the sources' dates cannot see an edited builder, so a step whose recorded code hash is not its current one is selected
/// too, as a plain build would run it. Only steps that recorded a code hash and published last time count (a failed or
/// never-built dataset or overlay is run by the source check already); steps named in <c>--keep</c> are left out.
/// </summary>
public static class CodeChanges
{
    /// <summary>Each step whose code changed since its last build, with the reason in words ("code changed: …").</summary>
    /// <param name="steps">Every step of the run with the code hash it would record now (null: not kept by its fingerprint).</param>
    /// <param name="includes">Whether a step may be selected (<c>--only</c> limits <c>--changed</c> to its ids).</param>
    /// <param name="describe">What a current code hash is, in words (<see cref="StepCode.NameOf"/>).</param>
    public static IReadOnlyDictionary<string, string> Find(
        BuildReport? previous, IEnumerable<(string Id, string? Code)> steps, Func<string, bool> includes, IReadOnlySet<string>? keep,
        Func<string, string> describe)
    {
        ArgumentNullException.ThrowIfNull(steps);
        ArgumentNullException.ThrowIfNull(includes);
        ArgumentNullException.ThrowIfNull(describe);
        var changed = new Dictionary<string, string>(StringComparer.Ordinal);
        if (previous is null)
        {
            return changed;
        }

        var recorded = previous.Steps
            .Where(s => s.Status is DatasetStatus.Published or DatasetStatus.Partial && s.Inputs?.Code is not null)
            .GroupBy(s => s.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Last().Inputs!.Code!, StringComparer.Ordinal);
        foreach (var (id, code) in steps)
        {
            if (code is not null && includes(id) && keep?.Contains(id) != true && recorded.TryGetValue(id, out var before) && before != code)
            {
                changed[id] = $"code changed: {describe(code)} (recorded {StepCode.Abbreviated(before)}, now {StepCode.Abbreviated(code)})";
            }
        }

        return changed;
    }
}
