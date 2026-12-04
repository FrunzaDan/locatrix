import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { valueOf } from '../utils/resource-value';
import { lastChecks } from '../utils/whats-new';
import { LocatrixDataSource } from './data-source.service';

/**
 * What changed in the published data and when its sources were last checked (ADR-0034 and its 2026-12-04 amendment):
 * the changelog and the build report's `freshness` checks. Each file is fetched only when a view first asks for it.
 */
@Injectable({ providedIn: 'root' })
export class FreshnessStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly wantChecks = signal(false);
  private readonly wantChangelog = signal(false);

  private readonly report = rxResource({
    params: () => (this.wantChecks() ? true : undefined),
    stream: () => this.dataSource.buildReport(),
  });
  private readonly changelogResource = rxResource({
    params: () => (this.wantChangelog() ? true : undefined),
    stream: () => this.dataSource.changelog(),
  });

  private readonly checks = computed(() => lastChecks(valueOf(this.report)));

  /** The changelog: undefined until {@link loadChangelog}, while it loads, or when it is missing. */
  readonly changelog = computed(() => valueOf(this.changelogResource));

  /** Whether the changelog has loaded or failed (missing), so a view can fall back. */
  readonly changelogSettled = computed(
    () => this.changelogResource.hasValue() || !!this.changelogResource.error(),
  );

  /** Starts fetching the changelog (once per app). */
  loadChangelog(): void {
    this.wantChangelog.set(true);
  }

  /** Starts fetching the build report for {@link lastChecked} (once per app). */
  loadChecks(): void {
    this.wantChecks.set(true);
  }

  /**
   * When `build --changed` last checked a step's sources (ISO time); null until {@link loadChecks}, when it never did,
   * or when the report is unavailable.
   */
  lastChecked(stepId: string): string | null {
    return this.checks().get(stepId) ?? null;
  }
}
