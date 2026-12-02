/** Mirrors src/API/LocatrixApi/Locatrix.Domain/Build/BuildReport.cs. */
export type IssueSeverity = 'info' | 'warning' | 'error';

export interface BuildIssue {
  readonly severity: IssueSeverity;
  readonly code: string;
  readonly message: string;
  readonly context?: string | null;
}

export interface BuildStepResult {
  readonly id: string;
  readonly kind: 'geography' | 'boundaries' | 'dataset' | string;
  readonly status: string;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly rowsRead: number;
  readonly rowsPublished: number;
  readonly issues: readonly BuildIssue[];
}

export interface BuildReport {
  readonly generatedAt: string;
  readonly steps: readonly BuildStepResult[];
}
