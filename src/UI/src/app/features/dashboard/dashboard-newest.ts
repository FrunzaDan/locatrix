import { versionDate } from '../../core/stores/whats-new';

export interface NewestDataset {
  readonly id: string;
  readonly title: string;
  /** `yyyy-MM-dd`, the date in the dataset's version (ADR-0009). */
  readonly date: string;
}

/** The datasets with the newest versions, newest first (ties by title); a version without a date is left out. */
export function newestDatasets(
  datasets: readonly { readonly id: string; readonly title: string; readonly version: string }[],
  limit: number,
): NewestDataset[] {
  return datasets
    .flatMap((d) => {
      const date = versionDate(d.version);
      return date ? [{ id: d.id, title: d.title, date }] : [];
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
    .slice(0, Math.max(0, limit));
}
