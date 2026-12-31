import { map, Observable, of, throwError } from 'rxjs';
import { ContentFigure, ContentText, ContentView } from '../interfaces/content';
import { Catalog, IndicatorDefinition } from '../interfaces/catalog';
import { GeographyArtifact, GeoLevel } from '../interfaces/geography';
import { PeersArtifact, PeerSeries } from '../interfaces/peers';
import { FakeDataSource, testCatalog, testDataset, withContent } from './fake-data-source';

/**
 * Similar places (ADR-0147) of a made-up country: 25 municipalities in a row, T00 to T24, each trait and measure a little higher
 * from one to the next, so the ones nearest to a place are its neighbours in the row. Every number is made up for the tests.
 */

const t = (en: string): ContentText => ({ en });
const COUNT = 25;
export const PEER_PLACES = Array.from(
  { length: COUNT },
  (_, i) => `T${String(i).padStart(2, '0')}`,
);

function figure(id: string, group: string, label: string, more: Partial<ContentFigure> = {}) {
  return {
    id,
    group,
    refs: [{ datasetId: `xx-${id}`, indicatorId: id }],
    label: t(label),
    texts: { about: t(`What ${label.toLowerCase()} counts.`) },
    ...more,
  };
}

export const PEERS_VIEW: ContentView = {
  id: 'similar-places',
  texts: {
    title: t('Places like this one'),
    alike: t('Alike means close on three things.'),
    unlike: t('Few places are like this one.'),
    note: t('Not a verdict.'),
  },
  figures: [
    figure('people', 'trait', 'Residents', { op: 'log' }),
    figure('old', 'trait', 'Older people'),
    figure('far', 'trait', 'Distance from a city'),
    figure('money', 'measure', 'Own money'),
    figure('homes', 'measure', 'New homes', { number: 3 }),
    figure('marks', 'measure', 'Exam marks'),
    figure('away', 'check', 'Registered here, living elsewhere', { number: 20 }),
  ],
};

function series(
  id: string,
  value: (i: number) => number | null,
  more: Partial<PeerSeries> = {},
): PeerSeries {
  return {
    id,
    datasetId: `xx-${id}`,
    indicatorId: id,
    period: '2024',
    values: PEER_PLACES.map((_, i) => value(i)),
    ...more,
  };
}

export const TEST_PEERS: PeersArtifact & { readonly checks: readonly PeerSeries[] } = {
  schemaVersion: 5,
  generatedAt: '2026-12-31T00:00:00Z',
  countryCode: 'XX',
  level: 'lau',
  count: 20,
  places: PEER_PLACES,
  traits: [
    series('people', (i) => 100 * 2 ** i),
    series('old', (i) => 10 + i),
    // The last municipality has no distance.
    series('far', (i) => (i === COUNT - 1 ? null : 5 * i)),
  ],
  measures: [
    series('money', (i) => 100 * i),
    // Half of them built nothing.
    series('homes', (i) => (i < 12 ? 0 : i), { fromPeriod: '2022' }),
    series('marks', (i) => (i < 6 ? 7 : null)),
  ],
  checks: [series('away', (i) => (i === 3 ? 31 : 5))],
};

function indicator(id: string, unit: string): IndicatorDefinition {
  return { id, name: id, unit, aggregation: 'none', decimals: 0, derivedLevels: [] };
}

export function peersCatalog(): Catalog {
  const units = {
    people: 'persons',
    old: '%',
    far: 'km',
    money: 'EUR',
    homes: '‰',
    marks: 'points',
    away: '%',
  };
  const catalog = testCatalog(
    Object.entries(units).map(([id, unit]) =>
      testDataset({
        id: `xx-${id}`,
        title: `Table of ${id}`,
        geoLevels: id === 'far' ? ['lau'] : ['nuts3', 'lau'],
        indicators: [indicator(id, unit)],
      }),
    ),
  );
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({
      ...c,
      levels: [...c.levels, { id: 'lau', name: 'Town', plural: 'Towns', hasBoundaries: true }],
      places: { path: 'places/XX', levels: ['lau'] },
    })),
  };
}

/** The made-up country with its peers file (`file` null: it fails to load). */
export class PeersSource extends FakeDataSource {
  constructor(private readonly file: PeersArtifact | null = TEST_PEERS) {
    super(peersCatalog());
    withContent(this, { views: [PEERS_VIEW] });
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return super.geography(countryCode).pipe(
      map((g) => ({
        ...g,
        entities: [
          ...g.entities,
          ...PEER_PLACES.map((id, i) => ({
            id,
            countryCode,
            name: `Town ${i}`,
            level: 'lau' as const,
            parentId: i % 2 ? 'XX2' : 'XX1',
          })),
        ],
      })),
    );
  }

  override peers(_countryCode: string, level: GeoLevel): Observable<PeersArtifact> {
    return this.file && level === this.file.level
      ? of(this.file)
      : throwError(() => new Error(`No peers for ${level}`));
  }
}
