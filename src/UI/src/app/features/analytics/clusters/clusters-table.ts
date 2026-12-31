import { formatNumber } from '../../../core/i18n/format';
import { IndicatorRef } from '../../../interfaces/catalog';
import { placeLink } from '../../../shared/url/app-links';
import { ClusterClass, ClusterRow } from './clusters-model';
import { categoryLabel, classLabel } from './clusters-texts';

/** The rows of the Clusters tab's table as written; each links to the place's page, at its value of the indicator. */
export function clusterTableRows(
  rows: readonly ClusterRow[],
  options: {
    readonly ref: IndicatorRef | undefined;
    readonly classes: readonly ClusterClass[];
    readonly format: (value: number) => string;
  },
) {
  return rows.map((r) => {
    const c = options.classes.find((k) => k.category === r.category);
    return {
      id: r.id,
      name: r.name,
      link: placeLink(r.id, options.ref),
      value: options.format(r.value),
      neighboursMean: options.format(r.neighboursMean),
      category: c ? classLabel(c.category, c.sense) : categoryLabel(r.category),
      pseudoP: formatNumber(r.pseudoP, 3),
    };
  });
}
