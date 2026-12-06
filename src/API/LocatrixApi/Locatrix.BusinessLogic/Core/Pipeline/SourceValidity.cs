using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>The date a source's data stops being valid, as the source itself states it, and what it is called in messages.</summary>
public sealed record SourceValidity(DateOnly Until, string What);

/// <summary>
/// A dataset or overlay builder whose source states how long it is valid (IGSU's flood areas). The pipeline asks on every
/// build, also when the step is kept (ADR-0038), because a kept step copies its old issues and so would never notice the
/// date nearing or passing.
/// </summary>
public interface IValidityChecked
{
    /// <summary>
    /// The validity the step's cached source states, read without any download or recomputation; null when the source
    /// states none. Throws, with the reason, when it cannot be read (not cached, unreadable): a published step then gets
    /// <see cref="ValidityCheck.Unknown"/>.
    /// </summary>
    Task<SourceValidity?> ValidUntilAsync(IRawStore raw, GeographyReference geography, CancellationToken ct);
}

/// <summary>The "valid until" check of a step's report entry: a warning shortly before the date, an error after it.</summary>
public static class ValidityCheck
{
    /// <summary>Days before the date from which the report carries a warning.</summary>
    public const int WarnDays = 60;

    public const string Expired = "source.expired";

    public const string Expiring = "source.expiring";

    /// <summary>The check itself failed, so the report cannot say whether the source is still valid.</summary>
    public const string Unknown = "source.validity-unknown";

    /// <summary>The issue for a validity on a day: an error once <paramref name="today"/> is past the date, a warning within <see cref="WarnDays"/> of it, else null.</summary>
    public static BuildIssue? Evaluate(SourceValidity validity, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(validity);
        var days = validity.Until.DayNumber - today.DayNumber;
        if (days < 0)
        {
            return new BuildIssue(IssueSeverity.Error, Expired,
                $"{validity.What} were valid until {Date(validity.Until)}, {-days} days ago; the publisher has not released a newer edition.");
        }

        return days <= WarnDays
            ? new BuildIssue(IssueSeverity.Warning, Expiring,
                $"{validity.What} are valid until {Date(validity.Until)}, in {days} days; check whether the publisher has released a newer edition.")
            : null;
    }

    /// <summary>
    /// The step with its validity issues replaced by today's (the step's status, files and other issues stay as they are).
    /// A step already carrying the same issues is returned as it is, so an unchanged day leaves the report's bytes alone.
    /// </summary>
    public static BuildStepResult Apply(BuildStepResult step, SourceValidity? validity, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(step);
        if (validity is null)
        {
            return step;
        }

        var issues = step.Issues.Where(i => i.Code is not (Expired or Expiring or Unknown)).ToList();
        if (Evaluate(validity, today) is { } issue)
        {
            issues.Add(issue);
        }

        return issues.SequenceEqual(step.Issues) ? step : step with { Issues = issues };
    }

    /// <summary>
    /// The step when its validity could not be checked: a <see cref="Unknown"/> warning with the reason, in place of an
    /// earlier "expiring" warning (its day count is no longer known) or "unknown" one. An earlier "expired" error stays:
    /// the date it names has passed, and only a successful check of a newer edition clears it.
    /// </summary>
    public static BuildStepResult ApplyUnknown(BuildStepResult step, string reason)
    {
        ArgumentNullException.ThrowIfNull(step);
        var issues = step.Issues.Where(i => i.Code is not (Expiring or Unknown)).ToList();
        issues.Add(new BuildIssue(IssueSeverity.Warning, Unknown,
            $"Could not read the date until which the source is valid ({reason}); the report cannot say whether it has expired."));
        return issues.SequenceEqual(step.Issues) ? step : step with { Issues = issues };
    }

    private static string Date(DateOnly d) => d.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
}
