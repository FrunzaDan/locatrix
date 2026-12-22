import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IndicatorRef, indicatorKey } from '../../interfaces/catalog';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { ConnectionGroup, connectionsOf, knowledgeIndex, KnownIndicator } from './connections';
import { KnowledgeService } from './knowledge.service';

/**
 * What an indicator is connected to (ADR-0100): the knowledge file joined to the patterns of `links.json`. Both are read
 * once and only when a view asks ({@link load}).
 */
@Injectable({ providedIn: 'root' })
export class ConnectionsService {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly knowledge = inject(KnowledgeService);

  private readonly wanted = signal(false);
  private readonly links = rxResource({
    params: () => (this.wanted() && this.knowledge.published() ? true : undefined),
    stream: () => this.dataSource.links(),
  });

  readonly loading = computed(() => this.knowledge.loading() || this.links.isLoading());
  /** The patterns' file failed: every other kind of connection is still shown, and the view says so. */
  readonly patternsFailed = computed(() => !!this.links.error());

  private readonly index = computed(() => {
    const artifact = this.knowledge.index()?.artifact;
    return artifact ? knowledgeIndex(artifact, valueOf(this.links)) : undefined;
  });

  private readonly known = computed(
    () =>
      new Map<string, KnownIndicator>(
        this.catalog
          .indicatorOptions()
          .map((o) => [o.key, { indicator: o.indicator, sourceIds: o.dataset.sourceIds }] as const),
      ),
  );

  load(): void {
    this.knowledge.load();
    this.wanted.set(true);
  }

  retry(): void {
    this.knowledge.retry();
    if (this.links.error()) {
      this.links.reload();
    }
  }

  /** The indicator's connections, those found at `level` when one is given. */
  of(ref: IndicatorRef, level: string | null = null): ConnectionGroup[] {
    const index = this.index();
    return index
      ? connectionsOf(index, indicatorKey(ref), (key) => this.known().get(key), level)
      : [];
  }
}
