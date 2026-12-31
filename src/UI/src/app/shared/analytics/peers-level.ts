import { computed, inject, Signal } from '@angular/core';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { ContentStore } from '../../core/stores/content-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { peersLevel, SIMILAR_VIEW } from './peers';

/** The level whose places have "Similar places" (ADR-0147), null while the content loads and where there is none. In an injection context. */
export function injectPeersLevel(): Signal<GeoLevel | null> {
  const catalog = inject(CatalogStore);
  const content = inject(ContentStore);
  return computed(() =>
    peersLevel(
      content.view(SIMILAR_VIEW),
      catalog.datasets(),
      (catalog.country()?.levels ?? []).map((l) => l.id),
    ),
  );
}
