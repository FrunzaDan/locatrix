/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Catalog } from '../../../interfaces/catalog';
import { ContentExamplesArtifact, CountryContentArtifact } from '../../../interfaces/content';
import { GeographyArtifact } from '../../../interfaces/geography';
import {
  ObservationRow,
  ObservationsArtifact,
  ObservationsManifest,
  ObservationsYearPart,
} from '../../../interfaces/observations';
import { CorrelationTemplateAxis } from '../../../core/config/country-content.constants';
import { isManifest, yearOf } from '../../../core/data/observation-parts';
import { PublishedValues, readObservations } from '../../../core/data/observation-table';
import { availableTemplates } from './correlation-templates';

// Every published correlation example (content/<CC>.examples.<language>.json, ADR-0063, ADR-0065) against the
// published data in public/data (the pipeline's output, which the production build ships): the catalog keeps it
// (indicators, periods, level with boundaries, ADR-0048 rules), it has its notes, and at least three places of its level have a value on
// every axis in its periods (and in Y's `yFrom`). Moved here from the browser suite in wave 22 (ADR-0072), which opened
// all of them one by one; e2e/correlation-templates.spec.ts keeps one example of each kind in the browser.

const DATA = join('public', 'data');
const read = <T>(path: string): T => JSON.parse(readFileSync(join(DATA, path), 'utf8')) as T;
const published = existsSync(join(DATA, 'catalog.json'));

describe.runIf(published)('published correlation examples', () => {
  const catalog = published ? read<Catalog>('catalog.json') : ({ countries: [] } as never);
  const rowsCache = new Map<string, readonly ObservationRow[]>();

  /** The rows of a dataset in one year (its yearly part, or the whole file). */
  function rowsOf(datasetId: string, year: string): readonly ObservationRow[] {
    const dataset = catalog.datasets.find((d) => d.id === datasetId)!;
    const key = `${datasetId} ${year}`;
    if (!rowsCache.has(key)) {
      const path = dataset.observationsPath;
      const file = read<PublishedValues | ObservationsManifest>(path);
      if (isManifest(file)) {
        const part = file.parts.find((p) => p.year === year);
        rowsCache.set(
          key,
          part
            ? readObservations<ObservationsYearPart>(part.path, read<PublishedValues>(part.path))
                .rows
            : [],
        );
      } else {
        rowsCache.set(key, readObservations<ObservationsArtifact>(path, file).rows);
      }
    }
    return rowsCache.get(key)!;
  }

  /** Places of `level` with a value of the axis' indicator in `period`. */
  function placesWithValue(
    axis: CorrelationTemplateAxis,
    period: string,
    places: ReadonlySet<string>,
  ): Set<string> {
    return new Set(
      rowsOf(axis.ref.datasetId, yearOf(period))
        .filter(
          (r) =>
            r[0] === axis.ref.indicatorId &&
            r[2] === period &&
            places.has(r[1]) &&
            r[3] !== null &&
            Number.isFinite(r[3]),
        )
        .map((r) => r[1]),
    );
  }

  for (const country of catalog.countries) {
    const content = country.content ? read<CountryContentArtifact>(country.content) : null;
    for (const [language, path] of Object.entries(content?.examples ?? {})) {
      it(`${country.code} ${language}: every example is offered and has at least three places`, () => {
        const examples = read<ContentExamplesArtifact>(path).correlations;
        expect(examples.length).toBeGreaterThan(0);
        const levels = Object.keys(country.boundaries) as (keyof typeof country.boundaries)[];
        const offered = availableTemplates(examples, catalog.datasets, levels).map((t) => t.id);
        expect(examples.map((e) => e.id).filter((id) => !offered.includes(id))).toEqual([]);

        const entities = read<GeographyArtifact>(country.entitiesPath).entities;
        const short: string[] = [];
        for (const example of examples) {
          if (!example.lookFor.trim()) {
            short.push(`${example.id}: no "what to look for"`);
          }
          const places = new Set(
            entities.filter((e) => e.level === example.level).map((e) => e.id),
          );
          let both = placesWithValue(example.x, example.x.period, places);
          const others = [
            [example.y, example.y.period],
            ...(example.yFrom ? [[example.y, example.yFrom] as const] : []),
            ...(example.z ? [[example.z, example.z.period] as const] : []),
          ] as const;
          for (const [axis, period] of others) {
            const has = placesWithValue(axis, period, places);
            both = new Set([...both].filter((id) => has.has(id)));
          }
          if (both.size < 3) {
            short.push(`${example.id}: ${both.size} places`);
          }
        }
        expect(short).toEqual([]);
        // Reads every example's observation files (~3 s alone, far more on a loaded machine).
      }, 120_000);
    }
  }
});
