/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Build/BuildReport.cs, checked against the artifact JSON
 * Schemas in `contract.ts` (ADR-0033).
 */
import type {
  BuildRun,
  IssueSeverity,
  StepFreshness,
  StepInputs,
  StepSources,
} from './generated/artifacts';

export type { BuildRun, IssueSeverity, StepFreshness, StepInputs, StepSources };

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
  /** Boundaries only: the hashed inputs that decide whether the level is rebuilt (ADR-0034). */
  readonly inputs?: StepInputs;
  /** The last `build --changed` check of this step (ADR-0034). */
  readonly freshness?: StepFreshness;
}

export interface BuildReport {
  readonly generatedAt: string;
  readonly steps: readonly BuildStepResult[];
  /** What the run was asked to build and the dependents it added (ADR-0034). */
  readonly run?: BuildRun;
}
