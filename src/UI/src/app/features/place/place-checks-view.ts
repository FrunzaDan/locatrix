import { CheckTests } from '../../interfaces/checks';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { formatPeriod, formatValue } from '../../core/i18n/format';
import { sideIndicators } from '../../shared/analytics/two-source-checks';
import { CheckSideView } from './place-page.views';

export function checkSide(
  catalog: CatalogStore,
  side: { datasetId: string; indicatorId: string; period: string; plus?: readonly string[] },
  value: number | null,
): CheckSideView {
  const dataset = catalog.dataset(side.datasetId);
  const indicator = dataset?.indicators.find((i) => i.id === side.indicatorId);
  return {
    dataset: dataset?.title ?? side.datasetId,
    datasetId: side.datasetId,
    indicators: sideIndicators(side)
      .map((id) => dataset?.indicators.find((i) => i.id === id)?.name ?? id)
      .join(' + '),
    value: value === null ? '–' : formatValue(value, indicator?.unit ?? '', 0),
    period: formatPeriod(side.period),
    sources: catalog.sources(dataset?.sourceIds ?? []),
  };
}

/** What a test that lists the place says about it, naming no side as wrong. */
export function checkFound(test: CheckTests): string {
  switch (test) {
    case 'b-above-a':
      return $localize`:On a place's page, a two-source check found that the second source counts more here than the first@@placeSections.checks.bAboveA:Source B counts more here than source A.`;
    case 'a-only':
      return $localize`:On a place's page, a two-source check found that only the first source counts some here@@placeSections.checks.aOnly:Source A counts some here and source B none.`;
    case 'b-only':
      return $localize`:On a place's page, a two-source check found that only the second source counts some here@@placeSections.checks.bOnly:Source B counts some here and source A none.`;
  }
}
