import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { PlaceSection } from '../place-sections';
import { datasetView, PlaceViewContext } from '../place-row-view';
import { SectionView } from '../place-page.views';

/**
 * The other place's sections as the page builds its own (`place-page.component.ts` `sections`): the same rows, ranks,
 * comparisons and links, worked out from the other place's file with its own view context.
 */
export function sectionViews(
  catalog: CatalogStore,
  ctx: PlaceViewContext,
  sections: readonly PlaceSection[],
): SectionView[] {
  return sections.map((s) => {
    const all = [...s.datasets, ...s.children.flatMap((c) => c.datasets)];
    return {
      id: s.id,
      name: catalog.categoryName(s.id),
      notes: s.notes,
      sources: catalog.sources([...new Set(all.flatMap((d) => d.dataset.sourceIds))]),
      datasets: s.datasets.map((d) => datasetView(ctx, d)),
      children: s.children.map((c) => ({
        id: c.id,
        name: catalog.categoryName(c.id),
        datasets: c.datasets.map((d) => datasetView(ctx, d)),
      })),
    };
  });
}
