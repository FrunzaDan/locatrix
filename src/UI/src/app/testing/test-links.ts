import { HttpErrorResponse } from '@angular/common/http';
import { Provider } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { DatasetInfo } from '../interfaces/catalog';
import { LinksArtifact, IndicatorLink, LinkChange } from '../interfaces/links';
import { LocatrixDataSource } from '../core/data/data-source.service';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/** One indicator in a test dataset: `xx-<name>/<name>` with the given category and optional sensitivity. */
function dataset(
  name: string,
  title: string,
  category: string,
  sensitivity?: 'justice' | 'identity' | 'civic',
): DatasetInfo {
  return testDataset({
    id: `xx-${name}`,
    title,
    category,
    indicators: [
      {
        id: name,
        name: title,
        unit: 'units',
        aggregation: 'none',
        decimals: 1,
        derivedLevels: [],
        ...(sensitivity ? { sensitivity } : {}),
      },
    ],
  });
}

export const TEST_LINK_DATASETS: readonly DatasetInfo[] = [
  dataset('population', 'Population', 'demographics'),
  dataset('doctors', 'Doctors', 'health'),
  dataset('income', 'Income', 'economy'),
  dataset('crime', 'Recorded offences', 'safety', 'justice'),
  dataset('schools', 'Schools', 'education'),
];

const side = (name: string, period = '2024') => ({
  datasetId: `xx-${name}`,
  indicatorId: name,
  period,
});

/** Controls of Testland's regions: size (population) and wealth (income). */
const CONTROLS = [
  { id: 'size', indicator: side('population') },
  { id: 'wealth', indicator: side('income') },
];

const link = (
  x: string,
  y: string,
  rho: number,
  n: number,
  partials: [number, number],
  within?: [number, number, number],
  change?: LinkChange,
): IndicatorLink => ({
  x: side(x),
  y: side(y),
  n,
  pearsonR: rho - 0.02,
  spearmanRho: rho,
  controls: [
    { controlId: 'size', n, partialRho: partials[0] },
    { controlId: 'wealth', n, partialRho: partials[1] },
  ],
  ...(within
    ? {
        within: {
          parentLevel: 'country',
          groups: within[0],
          sameSign: within[1],
          oppositeSign: within[2],
        },
      }
    : {}),
  ...(change ? { change } : {}),
});

/** A change test (ADR-0088) over 2014→2024 with the given ρ and n. */
const change = (spearmanRho: number, n: number): LinkChange => ({
  fromX: '2014',
  fromY: '2014',
  kind: 'percent',
  n,
  spearmanRho,
});

/**
 * The strongest first: a link that holds everywhere, one a control removes, one that flips, one with a sensitive side.
 * Changes (ADR-0088): the first moves together (ρ 0.41), the second not in changes (0.05), the third opposite (−0.35),
 * the last two have no change test.
 */
export const TEST_LINKS: LinksArtifact = {
  schemaVersion: 5,
  generatedAt: '2026-01-01T00:00:00Z',
  levels: [
    {
      countryCode: 'XX',
      level: 'country',
      indicatorsTested: 3,
      pairsTested: 3,
      pairsStrong: 0,
      controls: [],
      links: [],
    },
    {
      countryCode: 'XX',
      level: 'nuts3',
      indicatorsTested: 5,
      pairsTested: 10,
      pairsStrong: 6,
      controls: CONTROLS,
      groupLevel: 'country',
      links: [
        link('doctors', 'income', 0.92, 40, [0.7, 0.6], [3, 3, 0], change(0.41, 39)),
        link('crime', 'population', -0.81, 42, [-0.5, -0.4], [3, 1, 2], change(0.05, 41)),
        link('schools', 'income', 0.74, 38, [0.1, 0.5], [3, 2, 1], change(-0.35, 36)),
        link('doctors', 'schools', 0.66, 90, [-0.4, 0.5]),
        link('population', 'schools', 0.55, 30, [0.5, 0.45], [3, 3, 0]),
      ],
    },
    {
      countryCode: 'YY',
      level: 'nuts3',
      indicatorsTested: 1,
      pairsTested: 1,
      pairsStrong: 1,
      controls: [],
      links: [link('a', 'b', 0.9, 30, [0.5, 0.5])],
    },
  ],
  credits: {
    attribution: 'Source: Test office',
    sources: [],
    contents: [],
    disclaimer: 'Test.',
  },
};

/** The fake data source with the test datasets and {@link TEST_LINKS} (or none: no links published). */
export class LinksDataSource extends FakeDataSource {
  constructor(private readonly linksValue: LinksArtifact | null = TEST_LINKS) {
    super(testCatalog([...TEST_LINK_DATASETS]));
  }

  override links(): Observable<LinksArtifact> {
    return this.linksValue
      ? of(this.linksValue)
      : throwError(() => new HttpErrorResponse({ status: 404 }));
  }
}

export function provideLinks(links: LinksArtifact | null = TEST_LINKS): Provider {
  return { provide: LocatrixDataSource, useValue: new LinksDataSource(links) };
}
