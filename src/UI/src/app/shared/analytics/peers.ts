import { WrittenView } from '../../core/stores/country-content';
import { DatasetInfo } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { PeersArtifact, PeerSeries } from '../../interfaces/peers';
import { quantile } from './groups';
import { mean, ranks, standardDeviation } from './stats';

/**
 * Places like yours (ADR-0147), as plain data: which places of a level are most like one, by the traits the reader keeps, and
 * where the place stands among them on each measure. The build publishes values (`peers/<CC>/<level>.json`); the places are found
 * here, so leaving a trait out needs no other file. Findings only: no score, no better or worse.
 */

/** The written view (ADR-0104) that names the traits and the measures, and has their words. */
export const SIMILAR_VIEW = 'similar-places';
/** The figures of the view that say what "alike" means. */
const TRAIT_GROUP = 'trait';
/** Fewest traits that say anything about likeness: the reader can leave out the others. */
export const MIN_TRAITS = 2;
/** Fewest peers with a value for a sentence such as "higher than 14 of 20". */
export const MIN_PEERS_WITH_VALUE = 10;
/** One standard deviation of percentile ranks: a log position spreads as widely as a rank does. */
const PERCENTILE_SPREAD = 28.87;
/**
 * A place whose last peer is farther than this is unlike the others: 35 with five traits (93 of Romania's 3,181 municipalities,
 * 2026-12-31), and in the same measure per trait with fewer.
 */
const UNLIKE_FROM = 35;
const UNLIKE_TRAITS = 5;
/** Squared distances closer than this are the same one, added up in another order. */
const SAME = 1e-9;

/** A trait with how it is compared: `log` by its logarithm (residents), the others by rank. */
export interface PeerTrait extends Pick<PeerSeries, 'id' | 'values'> {
  readonly log: boolean;
}

/**
 * The level the country's peers file is for, as the build picks it: the finest one that every published trait of the view has.
 * `levels` are the country's, coarse first. Null without the view or with fewer than two published traits.
 */
export function peersLevel(
  view: WrittenView | undefined,
  datasets: readonly DatasetInfo[],
  levels: readonly GeoLevel[],
): GeoLevel | null {
  const traits = (view?.figures ?? [])
    .filter((f) => f.group === TRAIT_GROUP)
    .flatMap(({ refs: [ref] }) => {
      const dataset = datasets.find((d) => d.id === ref?.datasetId);
      return dataset?.indicators.some((i) => i.id === ref.indicatorId) ? [dataset] : [];
    });
  return traits.length < MIN_TRAITS
    ? null
    : (levels.filter((level) => traits.every((d) => d.geoLevels.includes(level))).at(-1) ?? null);
}

/** The traits kept: those the address names (`alike=a,b`), in the file's order; all of them when it names fewer than two. */
export function keptTraits<T extends { readonly id: string }>(
  traits: readonly T[],
  asked: string | null | undefined,
): readonly T[] {
  const wanted = new Set((asked ?? '').split(','));
  const kept = traits.filter((t) => wanted.has(t.id));
  return kept.length >= MIN_TRAITS ? kept : traits;
}

/** The address's `alike` for the kept traits: none when all are kept. */
export function alikeQuery(
  traits: readonly { readonly id: string }[],
  kept: ReadonlySet<string>,
): string | null {
  const ids = traits.map((t) => t.id).filter((id) => kept.has(id));
  return ids.length === traits.length ? null : ids.join(',');
}

/** The places most like one, nearest first. */
export interface NearestPeers {
  /** Their positions in {@link PeersArtifact.places}. */
  readonly at: readonly number[];
  /** How far each is: 0 is the same position on every trait. */
  readonly distances: readonly number[];
  /** Places of the level with every kept trait, this one included. */
  readonly compared: number;
  /** Even the last of them is far away: few places are like this one. */
  readonly unlike: boolean;
}

/** Whether a place has a value of the trait that can be compared: a logarithm needs one above 0. */
export function hasTrait(trait: PeerTrait, at: number): boolean {
  const value = trait.values[at];
  return typeof value === 'number' && (!trait.log || value > 0);
}

/**
 * Every trait as positions around 50, over the places that have all of them (`at`): percentile ranks, (rank − 0.5) / n × 100 with
 * ties sharing the mean of their ranks, or for a log trait 50 + 28.87 × the logarithm's standard score, so that a city of 300,000
 * is not next to a town of 40,000.
 */
export function peerPositions(traits: readonly PeerTrait[], size: number) {
  const at = Array.from({ length: size }, (_, i) => i).filter((i) =>
    traits.every((t) => hasTrait(t, i)),
  );
  const axes = traits.map((t) => {
    const values = at.map((i) => t.values[i]!);
    if (!t.log) {
      return ranks(values).map((rank) => ((rank - 0.5) / at.length) * 100);
    }
    const logs = values.map(Math.log);
    const middle = mean(logs);
    const spread = standardDeviation(logs);
    return logs.map((v) => (spread > 0 ? 50 + (PERCENTILE_SPREAD * (v - middle)) / spread : 50));
  });
  return { at, axes };
}

/** Finds the places most like one by the given traits; null for a place that lacks one of them, or that is alone. */
export function peerFinder(
  file: Pick<PeersArtifact, 'places' | 'count'>,
  traits: readonly PeerTrait[],
): (placeId: string) => NearestPeers | null {
  const { at, axes } = peerPositions(traits, file.places.length);
  const farFrom = UNLIKE_FROM * Math.sqrt(traits.length / UNLIKE_TRAITS);
  return (placeId) => {
    const from = at.indexOf(file.places.indexOf(placeId));
    if (from < 0 || at.length < 2) {
      return null;
    }
    const nearest = at
      .map((place, i) => ({
        place,
        squared: axes.reduce((sum, axis) => sum + (axis[from] - axis[i]) ** 2, 0),
      }))
      .filter((_, i) => i !== from)
      // Of two as near, the first id: the file's order is by id.
      .sort((a, b) =>
        Math.abs(a.squared - b.squared) < SAME ? a.place - b.place : a.squared - b.squared,
      )
      .slice(0, file.count);
    const distances = nearest.map((n) => Math.sqrt(n.squared));
    return {
      at: nearest.map((n) => n.place),
      distances,
      compared: at.length,
      unlike: distances[distances.length - 1] > farFrom,
    };
  };
}

/** On which side of all its peers a place lies on a trait; null when it is within them. */
export function outsidePeers(
  trait: Pick<PeerSeries, 'values'>,
  own: number,
  peers: readonly number[],
): 'above' | 'below' | null {
  const value = trait.values[own];
  const { peers: values } = peerStanding(trait, own, peers);
  if (typeof value !== 'number' || values.length === 0) {
    return null;
  }
  return value > values[values.length - 1] ? 'above' : value < values[0] ? 'below' : null;
}

/** Where a place stands among its peers on one measure. */
export interface PeerStanding {
  /** The place's own value; null when it has none. */
  readonly own: number | null;
  /** The peers' values, ascending. */
  readonly peers: readonly number[];
  /** Peers without a value. */
  readonly without: number;
  readonly median: number | null;
  /** The middle half of the peers' values, quartile to quartile; null without any. */
  readonly half: { readonly from: number; readonly to: number } | null;
  /** Peers with a lower value, and with the same one; null without an own value. */
  readonly above: number | null;
  readonly same: number | null;
}

export function peerStanding(
  measure: Pick<PeerSeries, 'values'>,
  own: number,
  peers: readonly number[],
): PeerStanding {
  const value = measure.values[own] ?? null;
  const values = peers
    .map((i) => measure.values[i])
    .filter((v): v is number => typeof v === 'number')
    .sort((a, b) => a - b);
  const any = values.length > 0;
  return {
    own: value,
    peers: values,
    without: peers.length - values.length,
    median: any ? quantile(values, 0.5) : null,
    half: any ? { from: quantile(values, 0.25), to: quantile(values, 0.75) } : null,
    above: value === null ? null : values.filter((v) => v < value).length,
    same: value === null ? null : values.filter((v) => v === value).length,
  };
}
