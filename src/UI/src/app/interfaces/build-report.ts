/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Build/BuildReport.cs, checked against the artifact JSON
 * Schemas in `contract.ts` (ADR-0033).
 */
import type {
  BuildFreshness,
  BuildRun,
  IssueSeverity,
  StepFreshness,
  StepInputs,
  StepSources,
} from './generated/artifacts';

export type { BuildFreshness, BuildRun, IssueSeverity, StepFreshness, StepInputs, StepSources };

export interface BuildIssue {
  readonly severity: IssueSeverity;
  readonly code: string;
  readonly message: string;
  readonly context?: string | null;
}

export interface BuildStepResult {
  readonly id: string;
  /** `geography`, `boundaries`, `dataset`, `overlay` or `texts` (the catalog texts step, ADR-0029). */
  readonly kind: string;
  readonly status: string;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly rowsRead: number;
  readonly rowsPublished: number;
  readonly issues: readonly BuildIssue[];
  /** The sources this step read, each with its own date as built (ADR-0034). */
  readonly sources?: StepSources;
  /** The step's fingerprint: what its files are made from, hashed; an unchanged one keeps the files (ADR-0034, ADR-0038). */
  readonly inputs?: StepInputs;
  /** Set when the step was kept, not run, because its fingerprint was unchanged: when its files were built (ADR-0038). */
  readonly keptSince?: string;
  /** The last `build --changed` check of this step (ADR-0034). */
  readonly freshness?: StepFreshness;
  /**
   * Set when the step has many issues: the file (relative to the data folder) that lists them all, a
   * `BuildStepIssues`; `issues` is then empty and `issueCounts` counts them by severity and code.
   */
  readonly issuesFile?: string;
  /** With `issuesFile`: how many issues of each severity and code the file lists. */
  readonly issueCounts?: readonly IssueCount[];
}

export interface IssueCount {
  readonly severity: IssueSeverity;
  readonly code: string;
  readonly count: number;
}

/** `build-report/<step id>.json`: every issue of one step of a build, in the order the step reported them. */
export interface BuildStepIssues {
  readonly schemaVersion: number;
  readonly id: string;
  /** The build report's `generatedAt`: the file belongs to that report. */
  readonly generatedAt: string;
  readonly issues: readonly BuildIssue[];
}

export interface BuildReport {
  /** The contract's version (ADR-0063): 5, or 4 in files the data source still reads. */
  readonly schemaVersion?: number;
  readonly generatedAt: string;
  readonly steps: readonly BuildStepResult[];
  /** What the run was asked to build and the dependents it added (ADR-0034). */
  readonly run?: BuildRun;
}
