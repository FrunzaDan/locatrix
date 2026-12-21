import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { valueOf } from './resource-value';
import { LocatrixDataSource } from '../data/data-source.service';

/**
 * What changed in the published data and when its sources were last checked (ADR-0034 and its 2026-12-04 amendment):
 * the changelog and the dates of the build report's `freshness` checks, in their own small file. Each file is fetched only when a view first asks for it.
 */
@Injectable({ providedIn: 'root' })
export class FreshnessStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly wantChecks = signal(false);
  private readonly wantChangelog = signal(false);

  private readonly checks = rxResource({
    params: () => (this.wantChecks() ? true : undefined),
    stream: () => this.dataSource.freshness(),
  });
  private readonly changelogResource = rxResource({
    params: () => (this.wantChangelog() ? true : undefined),
    stream: () => this.dataSource.changelog(),
  });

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

  /** Starts fetching the dates of the checks for {@link lastChecked} (once per app). */
  loadChecks(): void {
    this.wantChecks.set(true);
  }

  /**
   * When `build --changed` last checked a step's sources (ISO time); null until {@link loadChecks}, when it never did,
   * or when the dates are unavailable.
   */
  lastChecked(stepId: string): string | null {
    return valueOf(this.checks)?.checkedAt[stepId] ?? null;
  }
}
