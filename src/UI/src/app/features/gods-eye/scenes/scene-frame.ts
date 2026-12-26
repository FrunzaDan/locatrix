import { SceneIndicator, SceneInfo } from '../../../interfaces/catalog';
import { isRanked, TraitsOf } from '../../../shared/indicators/indicator-traits';

/**
 * Where a scene without an area of its own opens (ADR-0136): on the larger place (a county) that holds the most of the
 * places with the highest values of what the scene shows. One rule for every scene, from the published values alone.
 */

/** Of one indicator, the places in the highest tenth; of two, those in the highest fifth of both. */
const SHARE = { one: 1 / 10, both: 1 / 5 } as const;

/** Fewer ranked places than this have no highest tenth worth going to. */
const LEAST_RANKED = 20;

/** A larger place holding fewer of them than this is no better than the whole country. */
const LEAST_HELD = 3;

/** What a scene's rule found: the larger place to frame, and how many of its places are among the highest. */
export interface SceneFrame {
  readonly placeId: string;
  readonly count: number;
  /** The scene shows two indicators: the places are among the highest fifth of both. */
  readonly both: boolean;
}

/** The indicators the rule reads for a scene: what it fills, and what it compares. */
export function framingIndicators(scene: SceneInfo): readonly SceneIndicator[] {
  return scene.view.compare ? [scene.view.fill, scene.view.compare] : [scene.view.fill];
}

/**
 * Whether the rule chooses the scene's area: it names none, it shows published values at the finer level (a county
 * map shows the whole country), and places may be ranked by all it shows (never sensitive or categorical data, ADR-0048).
 */
export function framesByValues(
  scene: SceneInfo,
  fineLevel: string | null,
  indicatorOf: (indicator: SceneIndicator) => TraitsOf | undefined,
): boolean {
  const view = scene.view;
  return (
    !view.bbox &&
    !view.place &&
    (view.values ?? 'published') === 'published' &&
    view.level === fineLevel &&
    framingIndicators(scene).every((i) => isRanked(indicatorOf(i)))
  );
}

/**
 * The places holding the highest `share` of the values, never more: equal values stand together, so a group of them
 * that does not fit whole is left out.
 */
export function highest(values: ReadonlyMap<string, number>, share: number): ReadonlySet<string> {
  const room = Math.floor(values.size * share);
  const next = [...values.values()].sort((a, b) => b - a)[room];
  return new Set(
    values.size < LEAST_RANKED ? [] : [...values].filter(([, v]) => v > next).map(([id]) => id),
  );
}

/**
 * The larger place that holds the most of the places highest in every one of `layers` (one or two maps of place id to
 * value, without unranked, gap or flagged values). `larger` are the places to choose among in the published order,
 * which settles a tie; `largerOf` gives a place's own. Null when none holds enough.
 */
export function sceneFrame(
  layers: readonly ReadonlyMap<string, number>[],
  larger: readonly string[],
  largerOf: (id: string) => string | null | undefined,
): SceneFrame | null {
  const both = layers.length > 1;
  const [first, ...others] = layers.map((l) => highest(l, both ? SHARE.both : SHARE.one));
  const held = new Map<string, number>();
  for (const id of first ?? []) {
    const parent = others.every((o) => o.has(id)) ? largerOf(id) : null;
    if (parent) {
      held.set(parent, (held.get(parent) ?? 0) + 1);
    }
  }
  let best: SceneFrame | null = null;
  for (const placeId of larger) {
    const count = held.get(placeId) ?? 0;
    if (count >= LEAST_HELD && count > (best?.count ?? 0)) {
      best = { placeId, count, both };
    }
  }
  return best;
}
