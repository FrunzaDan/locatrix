import { IndicatorDefinition, IndicatorRef, parseIndicatorKey } from '../../interfaces/catalog';
import { KnowledgeArtifact, KnowledgeConcept } from '../../interfaces/knowledge';
import { IndicatorLink, LinksArtifact } from '../../interfaces/links';
import { PlaceArtifact, PlaceLatest } from '../../interfaces/place';
import { isForbiddenPair } from '../indicators/indicator-traits';

/**
 * How an indicator connects to the others (ADR-0100): the country's knowledge file joined to `links.json`. Pure: names
 * and published numbers in, groups of connections out. Nothing here is a cause, and nothing is computed but the choice
 * and the order of what is shown.
 */

/** Why two indicators belong together, in the order a reader meets the groups. */
export type ConnectionKind =
  /** Another source measures the same thing. */
  | 'other-source'
  /** Across places the two move together or apart (`links.json`). */
  | 'goes-with'
  /** This one is worked out from the other. */
  | 'made-from'
  /** The total this one is part of. */
  | 'part-of'
  /** The parts of this one. */
  | 'parts'
  /** The other is worked out from this one. */
  | 'used-in'
  /** The same source's other figures of the same thing. */
  | 'same-concept'
  /** An example question sets the two side by side. */
  | 'asked-with';

export const CONNECTION_KINDS: readonly ConnectionKind[] = [
  'other-source',
  'goes-with',
  'made-from',
  'part-of',
  'parts',
  'used-in',
  'same-concept',
  'asked-with',
];

/** At most this many connections of a kind are offered first; the panel says how many more there are. */
export const CONNECTIONS_SHOWN = 4;

export interface Connection {
  readonly key: string;
  readonly ref: IndicatorRef;
  /** The level the connection was found at; null when it holds at every level. */
  readonly level: string | null;
  /** The periods a pattern was found at, this indicator's first; null for the other kinds. */
  readonly periods: { readonly own: string; readonly other: string } | null;
  /** The pattern as `links.json` holds it; null for the other kinds. */
  readonly link: IndicatorLink | null;
}

export interface ConnectionGroup {
  readonly kind: ConnectionKind;
  readonly items: readonly Connection[];
}

/** An indicator as the joins need it: its definition and who publishes it. */
export interface KnownIndicator {
  readonly indicator: IndicatorDefinition;
  readonly sourceIds: readonly string[];
}

/** One end of a relation, kept under the other end's key. */
interface Edge {
  readonly kind: ConnectionKind;
  readonly other: string;
  readonly level: string | null;
}

/** The knowledge file joined once, for any number of questions. */
export interface KnowledgeIndex {
  readonly artifact: KnowledgeArtifact;
  readonly concepts: ReadonlyMap<string, KnowledgeConcept>;
  /** Indicator key → its concept. */
  readonly conceptOf: ReadonlyMap<string, KnowledgeConcept>;
  readonly edges: ReadonlyMap<string, readonly Edge[]>;
  readonly patterns: ReadonlyMap<string, readonly Connection[]>;
}

/** Which kind each end of a published relation sees; a kind not listed here (a later build's) is skipped. */
const ENDS: Readonly<
  Record<string, { readonly from: ConnectionKind; readonly to: ConnectionKind }>
> = {
  'made-from': { from: 'made-from', to: 'used-in' },
  'divided-by': { from: 'made-from', to: 'used-in' },
  'part-of': { from: 'part-of', to: 'parts' },
  'same-thing': { from: 'other-source', to: 'other-source' },
  'asked-with': { from: 'asked-with', to: 'asked-with' },
  // `goes-with` is read from links.json, which has its numbers.
};

export function knowledgeIndex(
  artifact: KnowledgeArtifact,
  links: LinksArtifact | undefined,
): KnowledgeIndex {
  const conceptOf = new Map<string, KnowledgeConcept>();
  for (const concept of artifact.concepts) {
    for (const key of concept.indicators) {
      conceptOf.set(key, concept);
    }
  }
  const edges = new Map<string, Edge[]>();
  for (const group of artifact.relations) {
    const ends = ENDS[group.kind];
    if (!ends) {
      continue;
    }
    for (const r of group.relations) {
      push(edges, r.from, { kind: ends.from, other: r.to, level: r.level ?? null });
      push(edges, r.to, { kind: ends.to, other: r.from, level: r.level ?? null });
    }
  }
  return {
    artifact,
    concepts: new Map(artifact.concepts.map((c) => [c.id, c] as const)),
    conceptOf,
    edges,
    patterns: patternsOf(links, artifact.countryCode),
  };
}

function patternsOf(
  links: LinksArtifact | undefined,
  countryCode: string,
): ReadonlyMap<string, readonly Connection[]> {
  const patterns = new Map<string, Connection[]>();
  for (const level of links?.levels ?? []) {
    if (level.countryCode !== countryCode) {
      continue;
    }
    for (const link of level.links) {
      for (const [own, other] of [
        [link.x, link.y],
        [link.y, link.x],
      ]) {
        const ref = { datasetId: other.datasetId, indicatorId: other.indicatorId };
        push(patterns, `${own.datasetId}/${own.indicatorId}`, {
          key: `${ref.datasetId}/${ref.indicatorId}`,
          ref,
          level: level.level,
          periods: { own: own.period, other: other.period },
          link,
        });
      }
    }
  }
  return patterns;
}

/**
 * The connections of an indicator, grouped, each other indicator once (under the first kind that names it). `level`
 * keeps what holds there. A pair that may not be shown together (justice × civic or identity) and an indicator the
 * catalog does not list are left out, even if a file held one.
 */
export function connectionsOf(
  index: KnowledgeIndex,
  key: string,
  known: (key: string) => KnownIndicator | undefined,
  level: string | null = null,
): ConnectionGroup[] {
  const own = known(key);
  if (!own) {
    return [];
  }
  const found = new Map<ConnectionKind, Connection[]>();
  const add = (kind: ConnectionKind, c: Connection) => push(found, kind, c);
  for (const edge of index.edges.get(key) ?? []) {
    const c = connection(edge.other, edge.level);
    if (c) {
      add(edge.kind, c);
    }
  }
  const strength = (c: Connection) => Math.abs(c.link?.spearmanRho ?? 0);
  for (const c of [...(index.patterns.get(key) ?? [])].sort((a, b) => strength(b) - strength(a))) {
    add('goes-with', c);
  }
  const concept = index.conceptOf.get(key);
  if (concept) {
    // The figures that show the concept best come first.
    for (const other of new Set([...concept.lead, ...concept.indicators])) {
      const sources = known(other)?.sourceIds ?? [];
      const c = connection(other, null);
      if (c) {
        add(sources.some((s) => own.sourceIds.includes(s)) ? 'same-concept' : 'other-source', c);
      }
    }
  }
  const taken = new Set([key]);
  return CONNECTION_KINDS.flatMap((kind) => {
    const items = (found.get(kind) ?? []).filter((c) => {
      const other = known(c.key);
      if (
        !other ||
        taken.has(c.key) ||
        (level && c.level && c.level !== level) ||
        isForbiddenPair(own.indicator, other.indicator)
      ) {
        return false;
      }
      taken.add(c.key);
      return true;
    });
    return items.length > 0 ? [{ kind, items }] : [];
  });
}

function connection(key: string, level: string | null): Connection | null {
  const ref = parseIndicatorKey(key);
  return ref ? { key, ref, level, periods: null, link: null } : null;
}

/** The place's latest published value of an indicator, from its file; undefined when it has none. */
export function latestOf(
  file: Pick<PlaceArtifact, 'datasets'> | null | undefined,
  ref: IndicatorRef,
): PlaceLatest | undefined {
  return (
    file?.datasets
      .find((d) => d.id === ref.datasetId)
      ?.indicators.find((i) => i.id === ref.indicatorId)?.latest ?? undefined
  );
}

/** How far from the middle (50 %) a place must sit on both sides before it is said to follow a pattern or not. */
export const MIDDLE_BAND = 10;

/**
 * Whether a place sits where a pattern would put it: `follows` (both high, both low, or one of each where the pattern
 * runs the other way), `differs`, or `middle` when either value is within {@link MIDDLE_BAND} points of the middle.
 * Null unless both latest values are of the pattern's own periods and ranked: the pattern says nothing of other years.
 */
export type PatternFit = 'follows' | 'differs' | 'middle';

export function patternFit(
  connection: Connection,
  own: { readonly latest: PlaceLatest | undefined; readonly indicator: IndicatorDefinition },
  other: { readonly latest: PlaceLatest | undefined; readonly indicator: IndicatorDefinition },
): PatternFit | null {
  const { link, periods } = connection;
  if (
    !link ||
    !periods ||
    own.latest?.period !== periods.own ||
    other.latest?.period !== periods.other
  ) {
    return null;
  }
  const a = shareBelow(own.latest, own.indicator);
  const b = shareBelow(other.latest, other.indicator);
  if (a === null || b === null) {
    return null;
  }
  if (Math.abs(a - 50) < MIDDLE_BAND || Math.abs(b - 50) < MIDDLE_BAND) {
    return 'middle';
  }
  return (a > 50 === b > 50) === link.spearmanRho > 0 ? 'follows' : 'differs';
}

/**
 * The share of the other places with a lower value, 0–100, tied places counted half: the published percentile is the
 * share worse, which is the share higher where lower is better (ADR-0015).
 */
export function shareBelow(
  latest: PlaceLatest,
  indicator: Pick<IndicatorDefinition, 'direction'>,
): number | null {
  const { percentile, of, tied } = latest;
  if (percentile === undefined || percentile === null || of < 2) {
    return null;
  }
  const worse = percentile + ((tied ?? 0) * 50) / (of - 1);
  return indicator.direction === 'lower-is-better' ? 100 - worse : worse;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) {
    list.push(value);
  } else {
    map.set(key, [value]);
  }
}
