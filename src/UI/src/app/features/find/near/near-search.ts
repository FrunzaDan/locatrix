import { computed, inject, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { boundaryCredit } from '../../../core/data/download-credits';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { GeoLevel } from '../../../interfaces/geography';
import { PlaceNames } from '../../../shared/geography/place-names';
import { centreRule, centresCredit, centreSources } from '../../../shared/map/place-centres';
import { FindCatalog } from '../find-catalog.service';
import { FindCircle } from '../map/find-map';
import { distancesFrom, parseNear } from './find-near';
import { kmNumber, nearHow, nearLine, NearWords } from './near-words';

/**
 * The page's state of the distance condition, from the level searched and the address's `near`: what it says, the
 * distances once the places' centres are in (loaded only when a place is searched around), and the circle on the map.
 * Called where the page may inject.
 */
export function nearSearch(level: Signal<GeoLevel | null>, text: Signal<string | undefined>) {
  const catalog = inject(CatalogStore);
  const find = inject(FindCatalog);
  const names = inject(PlaceNames);

  /** Whether the level has a distance condition at all. */
  const offered = computed(() => find.nearOffered(level()));
  const parsed = computed(() =>
    parseNear(level() ? text() : null, {
      offered: offered(),
      centre: (id) => find.centreId(id),
    }),
  );
  const condition = computed(() => parsed().near);
  const place = computed(() => names.name(condition()?.placeId ?? ''));
  const words = computed<NearWords | null>(() => {
    const near = condition();
    return near ? { km: kmNumber(near.km), place: place() } : null;
  });

  /** The levels whose places' centres are used: the finest, and the one searched. */
  const measured = computed(() => {
    const levels = [find.centreLevel(), level()].filter((l) => l !== null);
    return [...new Set(levels)];
  });

  const how = computed(() => {
    const [from, to = from] = measured().map((l) => centreRule(catalog, l));
    return nearHow(from ?? 'area', to ?? 'area', place());
  });

  const centreId = computed(() => condition()?.placeId);
  const centres = rxResource({
    params: () => {
      const shown = level();
      const id = centreId();
      return shown && id ? { level: shown, id } : undefined;
    },
    stream: ({ params }) => find.centres(params.level, params.id),
  });

  return {
    offered,
    condition,
    problems: computed(() => parsed().problems),
    place,
    words,
    /** The condition's line, to join to the others'; none without it. */
    lines: computed(() => {
      const near = words();
      return near ? [nearLine(near)] : [];
    }),
    failed: computed(() => !!centres.error()),
    distances: computed(() => {
      const shown = level();
      const loaded = valueOf(centres);
      return shown && loaded
        ? distancesFrom(loaded.centre, find.places(shown), loaded.places)
        : null;
    }),
    circle: computed<FindCircle | null>(() => {
      const near = condition();
      const loaded = valueOf(centres);
      return near && loaded
        ? { placeId: near.placeId, center: loaded.centre, radiusKm: near.km }
        : null;
    }),
    /** How the distances are measured, under the condition and in a download. */
    how,
    /** Who publishes what the centres come from. */
    sources: computed(() => [...new Set(measured().flatMap((l) => centreSources(catalog, l)))]),
    /** What a download says of the distances: how they are measured, and the credits of the centres. */
    note: computed(() => (condition() ? [how()] : [])),
    credits: computed(() =>
      condition()
        ? measured().map((l) =>
            centreRule(catalog, l) === 'people'
              ? centresCredit(l, catalog.levelName(l), centreSources(catalog, l))
              : boundaryCredit(l, catalog.levelName(l), catalog.boundarySource(l)),
          )
        : [],
    ),
  };
}
