import {
  BuildIssue,
  BuildReport,
  BuildStepIssues,
  BuildStepResult,
  IssueSeverity,
} from '../../interfaces/build-report';

/** The severities in the order the page lists them. */
export const SEVERITIES: readonly IssueSeverity[] = ['error', 'warning', 'info'];

/**
 * How many issues of each severity a step has: counted from its issues, or, for a step whose issues are in their own
 * file (`issuesFile`), from its `issueCounts` (the report lists those issues there, not inline).
 */
export function severityCounts(step: BuildStepResult): ReadonlyMap<IssueSeverity, number> {
  const counts = new Map<IssueSeverity, number>();
  const add = (severity: IssueSeverity, n: number) =>
    counts.set(severity, (counts.get(severity) ?? 0) + n);
  for (const issue of step.issues) {
    add(issue.severity, 1);
  }
  for (const c of step.issueCounts ?? []) {
    add(c.severity, c.count);
  }
  return counts;
}

/** The issues of a step, whether listed in the report or in its own file. */
export function issueTotal(step: BuildStepResult): number {
  return [...severityCounts(step).values()].reduce((a, b) => a + b, 0);
}

/** The URL of a step's issues file: the build's time in the query keeps a browser cache from mixing two builds. */
export function stepIssuesUrl(step: BuildStepResult, report: BuildReport): string | null {
  return step.issuesFile ? `${step.issuesFile}?v=${encodeURIComponent(report.generatedAt)}` : null;
}

/**
 * A step's issues from its file, checked against the report: the file must be this step's, from this build, and hold as
 * many issues of each severity and code as the report counts. Throws otherwise, so the page says the list could not be
 * shown instead of showing another build's list or a partial one.
 */
export function checkedIssues(
  step: BuildStepResult,
  report: BuildReport,
  file: BuildStepIssues,
): readonly BuildIssue[] {
  if (file.id !== step.id || file.generatedAt !== report.generatedAt) {
    throw new Error(
      `${step.issuesFile}: issues of ${file.id} built ${file.generatedAt}, not of ${step.id} built ${report.generatedAt}`,
    );
  }
  const expected = new Map(
    (step.issueCounts ?? []).map((c) => [`${c.severity}/${c.code}`, c.count]),
  );
  const found = new Map<string, number>();
  for (const issue of file.issues) {
    const key = `${issue.severity}/${issue.code}`;
    found.set(key, (found.get(key) ?? 0) + 1);
  }
  const same =
    expected.size === found.size && [...expected].every(([key, n]) => found.get(key) === n);
  if (!same) {
    throw new Error(`${step.issuesFile}: the issues do not match the report's counts`);
  }
  return file.issues;
}

/** A step's issues grouped by severity (errors, warnings, info), empty groups left out. */
export function issueGroups(
  issues: readonly BuildIssue[],
): { severity: IssueSeverity; issues: readonly BuildIssue[] }[] {
  return SEVERITIES.map((severity) => ({
    severity,
    issues: issues.filter((i) => i.severity === severity),
  })).filter((g) => g.issues.length > 0);
}
