import { DatasetInfo } from '../interfaces/catalog';
import { GeoLevel } from '../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../interfaces/observations';
import { PlaceArtifact, PlaceDataset, PlaceIndicator, PlaceLatest } from '../interfaces/place';
import { rankDirection } from '../shared/indicators/indicator-traits';

export interface PlaceFileSpec {
  readonly placeId: string;
  readonly level: GeoLevel;
  readonly countryId: string;
  /** Every place of the level, this one included: the peers it is ranked among. */
  readonly peerIds: ReadonlySet<string>;
  /** The datasets published at the level, in catalog order. */
  readonly datasets: readonly DatasetInfo[];
  /** Every dataset's observations by dataset id. */
  readonly observations: ReadonlyMap<string, Pick<ObservationsArtifact, 'columns' | 'rows'>>;
  /** The version the file says each dataset was copied from; the catalog's by default. */
  readonly versions?: Readonly<Record<string, string>>;
}

/**
 * A place file built from observations the way the contract says the pipeline builds it (ADR-0037), written apart from
 * the app's own ranking code so specs can check the two against each other: rank 1 = best with a direction, else the
 * highest; coverage-gap values left out of rank, `of`, percentile and average; ties share the better rank;
 * percentile = (of − rank) ÷ (of − 1) × 100, one decimal. `latest` is the place's latest period with a value.
 */
export function buildPlaceFile(spec: PlaceFileSpec): PlaceArtifact {
  const datasets: PlaceDataset[] = [];
  const missing: string[] = [];
  for (const dataset of spec.datasets) {
    const observations = spec.observations.get(dataset.id);
    const entry = observations ? placeDataset(spec, dataset, observations) : null;
    if (entry) {
      datasets.push(entry);
    } else {
      missing.push(dataset.id);
    }
  }
  return {
    schemaVersion: 5,
    id: spec.placeId,
    name: spec.placeId,
    level: spec.level,
    countryCode: spec.countryId,
    version: '20260101-00000000',
    attribution: 'Source: Test office',
    sources: [],
    contentsPath: 'places/XX/contents.json',
    disclaimer: 'Test data.',
    peers: { count: spec.peerIds.size },
    neighbours: [],
    datasets,
    missing,
  };
}

function placeDataset(
  spec: PlaceFileSpec,
  dataset: DatasetInfo,
  observations: Pick<ObservationsArtifact, 'columns' | 'rows'>,
): PlaceDataset | null {
  const flagColumn = observations.columns.length > 4;
  const flagOf = (row: ObservationRow) => (flagColumn ? (row[4] ?? null) : null);
  const gapCodes = new Set(
    (dataset.flags ?? []).filter((f) => f.coverageGap || f.smallGroup).map((f) => f.code),
  );
  const own = observations.rows.filter((r) => r[1] === spec.placeId);
  const periods = [...new Set(own.map((r) => r[2]))].sort((a, b) => a.localeCompare(b));
  if (periods.length === 0) {
    return null;
  }
  const indicators: PlaceIndicator[] = [];
  for (const indicator of dataset.indicators) {
    const mine = own.filter((r) => r[0] === indicator.id);
    if (mine.length === 0) {
      continue;
    }
    const at = (p: string) => mine.find((r) => r[2] === p);
    const values = periods.map((p) => at(p)?.[3] ?? null);
    const flags = periods.map((p) => {
      const row = at(p);
      return row ? flagOf(row) : null;
    });
    const period = periods.filter((p) => at(p)).at(-1)!;
    const row = at(period)!;
    const flag = flagOf(row);
    const peers = observations.rows.filter(
      (r) =>
        r[0] === indicator.id &&
        r[2] === period &&
        spec.peerIds.has(r[1]) &&
        !gapCodes.has(flagOf(r) ?? ''),
    );
    const sign = rankDirection(indicator) === 'lower-is-better' ? -1 : 1;
    const peerValues = peers.map((r) => r[3]).sort((a, b) => sign * (b - a));
    const of = peerValues.length;
    const rank = gapCodes.has(flag ?? '')
      ? null
      : 1 + peerValues.filter((v) => sign * (v - row[3]) > 0).length;
    const country = observations.rows.find(
      (r) => r[0] === indicator.id && r[1] === spec.countryId && r[2] === period,
    );
    const latest: PlaceLatest = {
      period,
      value: row[3],
      ...(flag ? { flag } : {}),
      ...(rank !== null ? { rank } : {}),
      of,
      ...(rank !== null && of > 1
        ? { percentile: Math.round(((of - rank) / (of - 1)) * 1000) / 10 }
        : {}),
      ...(country ? { countryValue: country[3] } : {}),
      ...(country && flagOf(country) ? { countryFlag: flagOf(country)! } : {}),
      ...(of > 0 ? { average: peerValues.reduce((a, b) => a + b, 0) / of } : {}),
    };
    indicators.push({
      id: indicator.id,
      values,
      ...(flags.some((f) => f !== null) ? { flags } : {}),
      latest,
    });
  }
  return {
    id: dataset.id,
    version: spec.versions?.[dataset.id] ?? dataset.version,
    periods,
    indicators,
  };
}
