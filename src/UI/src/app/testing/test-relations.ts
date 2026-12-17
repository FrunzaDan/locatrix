import { Observable, of, throwError } from 'rxjs';
import { Catalog, DatasetInfo, IndicatorDefinition } from '../interfaces/catalog';
import { GeoLevel, GeographyArtifact } from '../interfaces/geography';
import { RelationIndicator, RelationsArtifact } from '../interfaces/relations';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/**
 * Relations test data (ADR-0090), phase 0 of the 2026-12-17 wave: a `lau` level of the fictional country "XX" with
 * {@link RELATION_PLACES} places `XX_1` … in four parents `XX1` … `XX4`, the three controls (size, wealth, age) and
 * indicators of every kind the Relations tab and the evidence checks meet: one that follows wealth, one that follows age
 * (civic), one justice and one identity indicator (never paired with each other or with civic), two per-inhabitant
 * indicators sharing the population, a family pair, a mostly-zero one, and one with an earlier period. Deterministic
 * (a fixed linear congruential generator), so specs can assert exact values.
 */

export const RELATION_PLACES = 40;
export const RELATION_PARENTS = ['XX1', 'XX2', 'XX3', 'XX4'] as const;

function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/** The base series every indicator is built from, one value per place. */
function bases() {
  const next = generator(17);
  const size: number[] = [];
  const wealth: number[] = [];
  const age: number[] = [];
  const population: number[] = [];
  const noise: number[] = [];
  for (let i = 0; i < RELATION_PLACES; i++) {
    size.push(round(20 + 400 * next() ** 2, 1));
    wealth.push(round(500 + 2500 * next(), 0));
    age.push(round(60 + 120 * next(), 1));
    population.push(Math.round(800 + 30000 * next() ** 3));
    noise.push(next() - 0.5);
  }
  return { size, wealth, age, population, noise, next };
}

function indicator(
  id: string,
  category: string,
  values: readonly (number | null)[],
  extra: Partial<RelationIndicator> = {},
): RelationIndicator {
  return {
    datasetId: `xx-${id}`,
    indicatorId: id,
    period: '2024',
    n: values.filter((v) => v !== null).length,
    category,
    perInhabitant: false,
    values: [...values],
    ...extra,
  };
}

/** The relations file of the test level; `overrides` replaces any member. */
export function testRelations(overrides: Partial<RelationsArtifact> = {}): RelationsArtifact {
  const b = bases();
  const places = Array.from({ length: RELATION_PLACES }, (_, i) => `XX_${i + 1}`);
  const parents = places.map((_, i) => RELATION_PARENTS[i % RELATION_PARENTS.length]);
  const jobs = b.wealth.map((w, i) => round(w / 30 + 15 * b.noise[i], 1));
  const turnout = b.age.map((a, i) => round(70 - a / 8 + 6 * b.noise[i], 1));
  const crime = b.size.map((s, i) => round(5 + s / 40 + 3 * b.noise[i], 2));
  const minority = b.noise.map((v, i) =>
    i % 5 === 0 ? round(30 * (v + 0.5), 1) : round(2 * (v + 0.5), 1),
  );
  // Two per-inhabitant indicators whose numerators are unrelated: any ρ between them comes from the shared population.
  const next = generator(99);
  const grants = b.population.map((p) => round((2e6 + 4e6 * next()) / p, 1));
  const roads = b.population.map((p) => round((5e3 + 1e4 * next()) / p, 3));
  const share65 = b.age.map((a, i) => round(10 + a / 9 + b.noise[i], 1));
  const mostlyZero = places.map((_, i) => (i % 8 === 0 ? 3 : 0));
  const doctors = b.size.map((s, i) => (i === 7 ? null : round(2 + s / 100 + b.noise[i], 2)));
  const doctorsEarlier = doctors.map((d, i) =>
    d === null ? null : round(d * 0.9 + 0.3 * b.noise[(i + 3) % RELATION_PLACES], 2),
  );
  return {
    schemaVersion: 4,
    generatedAt: '2026-12-17T00:00:00Z',
    countryCode: 'XX',
    level: 'lau',
    places,
    parents,
    controls: [
      {
        id: 'size',
        indicator: { datasetId: 'xx-density', indicatorId: 'density', period: '2024' },
      },
      {
        id: 'wealth',
        indicator: { datasetId: 'xx-income', indicatorId: 'income', period: '2024' },
      },
      { id: 'age', indicator: { datasetId: 'xx-ageing', indicatorId: 'ageing', period: '2024' } },
    ],
    population: b.population,
    populationIndicator: { datasetId: 'xx-population', indicatorId: 'population', period: '2024' },
    registerRatio: places.map((_, i) =>
      i === 3 ? 2.4 : i === 11 ? 1.6 : round(1 + 0.1 * b.noise[i], 3),
    ),
    indicators: [
      indicator('density', 'demographics', b.size),
      indicator('income', 'economy', b.wealth, { perInhabitant: true }),
      indicator('ageing', 'demographics', b.age, { families: ['age-structure'] }),
      indicator('jobs', 'labour', jobs),
      indicator('turnout', 'civic', turnout, { sensitivity: 'civic' }),
      indicator('offences', 'safety', crime, { sensitivity: 'justice' }),
      indicator('minority', 'society', minority, { sensitivity: 'identity' }),
      indicator('grants', 'public-money', grants, { perInhabitant: true }),
      indicator('roads', 'infrastructure', roads, { perInhabitant: true }),
      indicator('share65', 'demographics', share65, { families: ['age-structure'] }),
      indicator('rare', 'heritage', mostlyZero),
      indicator('doctors', 'health', doctors, {
        earlierPeriod: '2019',
        earlierValues: doctorsEarlier,
      }),
    ],
    ...overrides,
  };
}

/** Catalog names of the test indicators (agent C, relations wave). */
const NAMES: Record<string, string> = {
  density: 'Population density',
  income: 'Income per person',
  ageing: 'Ageing index',
  jobs: 'Jobs per 1,000',
  turnout: 'Turnout',
  offences: 'Recorded offences',
  minority: 'Minority share',
  grants: 'Grants per inhabitant',
  roads: 'Roads per inhabitant',
  share65: 'Share aged 65+',
  rare: 'Listed monuments',
  doctors: 'Doctors per 1,000',
};

/**
 * A catalog of the relations file's indicators (each in its own dataset `xx-<id>`, at a `lau` level of 40 places under
 * four `nuts3` parents), with each indicator's category and sensitivity as the file says.
 */
export function relationsCatalog(artifact: RelationsArtifact = testRelations()): Catalog {
  const datasets: DatasetInfo[] = artifact.indicators.map((i) => {
    const indicator: IndicatorDefinition = {
      id: i.indicatorId,
      name: NAMES[i.indicatorId] ?? i.indicatorId,
      unit: 'units',
      aggregation: 'none',
      decimals: 2,
      derivedLevels: [],
      ...(i.sensitivity
        ? { sensitivity: i.sensitivity as IndicatorDefinition['sensitivity'] }
        : {}),
    };
    return testDataset({
      id: i.datasetId,
      title: NAMES[i.indicatorId] ?? i.indicatorId,
      category: i.category,
      periods: [i.period],
      geoLevels: ['lau'],
      entityCount: RELATION_PLACES,
      observationCount: i.n,
      observationsPath: `datasets/${i.datasetId}/observations.json`,
      indicators: [indicator],
    });
  });
  const catalog = testCatalog(datasets);
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({
      ...c,
      levels: [
        ...c.levels,
        { id: 'lau', name: 'Commune', hasBoundaries: true, plural: 'Communes' },
      ],
    })),
    categories: [...new Set(artifact.indicators.map((i) => i.category))].map((id) => ({
      id,
      name: id.charAt(0).toUpperCase() + id.slice(1),
    })),
  };
}

/** The fake data with the relations file at `lau` (none at another level) and places for both levels. */
export class RelationsData extends FakeDataSource {
  constructor(
    catalog: Catalog = relationsCatalog(),
    private readonly file: RelationsArtifact | null = testRelations(),
  ) {
    super(catalog);
  }

  override relations(countryCode: string, level: GeoLevel): Observable<RelationsArtifact> {
    return this.file && level === this.file.level
      ? of(this.file)
      : throwError(() => new Error(`${countryCode}: no relations for ${level}`));
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        ...RELATION_PARENTS.map((id) => ({
          id,
          countryCode,
          name: `Region ${id}`,
          level: 'nuts3' as GeoLevel,
          parentId: 'XX',
          codes: [],
        })),
        ...Array.from({ length: RELATION_PLACES }, (_, i) => ({
          id: `XX_${i + 1}`,
          countryCode,
          name: `Commune ${i + 1}`,
          level: 'lau' as GeoLevel,
          parentId: RELATION_PARENTS[i % RELATION_PARENTS.length],
          codes: [],
        })),
      ],
    });
  }
}
