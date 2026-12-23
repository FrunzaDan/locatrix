import { SceneIndicator, SceneInfo, SceneScatter } from '../../../interfaces/catalog';
import {
  currentDatasetId,
  currentOverlayId,
  FormerIds,
  NO_FORMER_IDS,
} from '../../../core/ids/former-ids';
import { CARD_PARAMS } from '../gods-eye-cards.service';
import { isAxisCandidate, mayCombine, TraitsOf } from '../../../shared/indicators/indicator-traits';

/**
 * God's Eye scenes (ADR-0043) as links. A scene's structured view becomes God's Eye's query (`map-url-state.ts`):
 * `layer`, `period`, `compare`, `overlays`, `measures`, `values`, `from`, `place`, and `scene=<id>` while the reader
 * keeps it unchanged; its scatter becomes Analytics → Correlation's query (`analytics-url-state.ts`). A dataset or
 * overlay id a scene names by a former id (ADR-0063; a catalog's scenes use current ids, the pipeline checks them) is
 * written as the current one: opening a scene is a navigation within the page, which the route guard does not see.
 */

/** The God's Eye query parameters a scene sets; null removes a parameter (the camera, basemap and opacity stay). */
export type SceneQuery = Readonly<Record<string, string | null>>;

/** "<dataset id>/<indicator id>": the indicator key both pages use (its dataset id the current one). */
export function sceneIndicatorKey(
  indicator: SceneIndicator,
  ids: FormerIds = NO_FORMER_IDS,
): string {
  return `${currentDatasetId(ids, indicator.datasetId)}/${indicator.indicatorId}`;
}

/** The overlay ids a scene switches on, in its order (current ids). */
export function sceneOverlayIds(scene: SceneInfo, ids: FormerIds = NO_FORMER_IDS): string[] {
  return (scene.view.overlays ?? []).map((id) => currentOverlayId(ids, id));
}

/** God's Eye's query for a scene: every layer parameter is set or cleared, so nothing of the view before stays. */
export function sceneMapQuery(scene: SceneInfo, ids: FormerIds = NO_FORMER_IDS): SceneQuery {
  const view = scene.view;
  const overlays = sceneOverlayIds(scene, ids);
  // God's Eye's `measures=` takes `overlay:property` pairs (`map-url-state.ts`).
  const measures = (view.measures ?? []).map(
    (m) => `${currentOverlayId(ids, m.overlayId)}:${m.property}`,
  );
  return {
    layer: sceneIndicatorKey(view.fill, ids),
    period: view.fill.period ?? null,
    compare: view.compare ? sceneIndicatorKey(view.compare, ids) : null,
    overlays: overlays.length > 0 ? overlays.join(',') : null,
    measures: measures.length > 0 ? measures.join(',') : null,
    ohide: null,
    values: view.values && view.values !== 'published' ? view.values : null,
    from: view.from ?? null,
    pop: null,
    place: view.place ?? null,
    feature: null,
    // A card that is open would cover what the scene shows.
    ...Object.fromEntries(CARD_PARAMS.map((param) => [param, null])),
    scene: scene.id,
  };
}

/** Analytics → Correlation's query for a scene's scatter (x, y, their periods and the level). */
export function sceneScatterQuery(
  scatter: SceneScatter,
  ids: FormerIds = NO_FORMER_IDS,
): SceneQuery {
  return {
    tab: 'correlation',
    x: sceneIndicatorKey(scatter.x, ids),
    xperiod: scatter.x.period ?? null,
    y: sceneIndicatorKey(scatter.y, ids),
    yperiod: scatter.y.period ?? null,
    level: scatter.level,
  };
}

/** The query parameters that are the map's layers: a change to any of them leaves the scene. */
export const SCENE_LAYER_PARAMS = [
  'layer',
  'period',
  'compare',
  'overlays',
  'measures',
  'ohide',
  'values',
  'from',
  'pop',
] as const;

/** The layer part of a God's Eye query, as one comparable text. */
export function sceneLayerSignature(params: Readonly<Record<string, unknown>>): string {
  return JSON.stringify(SCENE_LAYER_PARAMS.map((key) => params[key] ?? null));
}

/** The box to frame for a scene: its own, else the country's; null when neither is known (or it frames a place). */
export function sceneBox(
  scene: SceneInfo,
  countryBox: readonly number[] | null | undefined,
): readonly [number, number, number, number] | null {
  if (scene.view.place) {
    return null;
  }
  const box = scene.view.bbox ?? countryBox;
  return box && box.length === 4 ? [box[0], box[1], box[2], box[3]] : null;
}

/**
 * Whether a scene may be offered (ADR-0048): its fill and compared layer never pair justice with civic data, nor do
 * its scatter's axes, and a scatter has no categorical axis. `indicatorOf` reads the catalog (undefined: not there).
 */
export function sceneAllowed(
  scene: SceneInfo,
  indicatorOf: (indicator: SceneIndicator) => TraitsOf | undefined,
): boolean {
  const view = scene.view;
  const layers = [view.fill, ...(view.compare ? [view.compare] : [])].map(indicatorOf);
  const scatter = scene.scatter ? [scene.scatter.x, scene.scatter.y].map(indicatorOf) : [];
  return (
    mayCombine(layers) &&
    (layers.length < 2 || layers.every((i) => isAxisCandidate(i))) &&
    mayCombine(scatter) &&
    scatter.every((i) => isAxisCandidate(i))
  );
}
