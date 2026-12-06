import { GeoLevel } from '../../interfaces/geography';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { creditLines, credits, datasetCredit } from '../../core/data/download-credits';
import { downloadCsv, slug } from '../../shared/export/export';
import { PLACE_CSV_HEADER, placeCategories, placeCsvRows } from './place-file';
import { PlaceArtifact } from '../../interfaces/place';

/** Downloads the place's own file as CSV, with the credits of its datasets as notes. */
export function exportPlaceCsv(
  file: PlaceArtifact | null | undefined,
  catalog: CatalogStore,
  appName: string,
): void {
  if (!file) {
    return;
  }
  // Every value of the place's own file, parts of a whole included; never an ancestor's.
  const order = (catalog.catalog()?.categories ?? []).map((c) => c.id);
  const groups = placeCategories(file, catalog.datasets(), order).flatMap((c) => c.datasets);
  const notes = creditLines(
    credits(
      groups.map((g) =>
        datasetCredit(g.dataset, catalog.sources(g.dataset.sourceIds), {
          appName: appName,
          indicatorIds: g.rows.map((r) => r.indicator.id),
          levels: [file.level],
          levelName: (l: GeoLevel) => catalog.levelName(l),
        }),
      ),
      appName,
    ),
  );
  downloadCsv(
    `${slug(file.name)}-${slug(file.id)}.csv`,
    PLACE_CSV_HEADER,
    placeCsvRows(
      file,
      groups.flatMap((g) => g.rows),
    ),
    notes,
  );
}
