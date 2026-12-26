import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { formatNumber } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { MAP_INK } from '../../../core/theme/palette';
import { SourceInfo } from '../../../interfaces/catalog';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { FooterLayer } from '../../../shared/export/image-credits';
import { MARK_SIDE } from '../../../shared/map/choropleth-map/marker-canvas';
import {
  CountedPopulation,
  countedPopulation,
  flagsText,
  heldRequest,
  otherYearText,
  peopleText,
  populationCandidates,
  PopulationRequest,
} from '../../../shared/map/people-bars/people-bars';
import {
  circleUnit,
  MapCircles,
  sizeLegend,
  smallestTrue,
} from '../../../shared/map/people-circles/people-circles';
import { centreSources, levelCentres } from '../../../shared/map/place-centres';
import { DrawMode, drawQuery, parseDraw } from '../../../shared/url/explore-url-state';
import { ExploreQuery } from '../explore-query.service';
import { ExploreSelection } from '../explore-selection.service';
import { ExploreValues } from '../explore-values.service';
import { ExploreWords } from '../explore-words.service';
import { ExploreSwipe } from '../swipe/explore-swipe.service';

/** The largest circle (px radius) of the size legend beside the switch. */
const LEGEND_RADIUS = 14;

/** The circles drawn, with whom they count. */
interface DrawnCircles {
  readonly circles: MapCircles;
  readonly population: CountedPopulation;
}

/**
 * How the map draws the places (ADR-0134): their areas, or circles sized by their people. The population and the places'
 * middles are read only once "People" is chosen. The choice is in the address (`draw`), written by the page's link sync.
 */
@Injectable()
export class ExploreDraw {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly query = inject(ExploreQuery);
  private readonly selection = inject(ExploreSelection);
  private readonly values = inject(ExploreValues);
  private readonly words = inject(ExploreWords);
  private readonly swipe = inject(ExploreSwipe);

  /** What was asked for: the link's, then the reader's (an echo of this page's own write is not the link's). */
  private readonly choice = linkedSignal<string | undefined, DrawMode>({
    source: () => this.query.link.draw(),
    computation: (now, previous) =>
      !previous || this.query.fromOutside('draw', previous.source, now)
        ? parseDraw(now).mode
        : previous.value,
  });
  /** The address of the choice: it stays while the map cannot follow it, and is drawn again once it can. */
  readonly queryValue = computed(() => drawQuery(this.choice()));
  /** The map's zoom: the size legend shows the circles as large as the map does. */
  readonly zoom = signal<number | null>(null);

  private readonly nearest = computed<PopulationRequest | undefined>(() => {
    const level = this.selection.mapLevel();
    const period = this.selection.selectedPeriod();
    const placeIds = this.selection.placeIds();
    return level && period && placeIds.size > 0
      ? {
          level,
          period,
          placeIds,
          candidates: populationCandidates(
            this.catalog.datasets(),
            this.geography.countryCode,
            level,
            period,
            this.selection.option(),
          ),
        }
      : undefined;
  });
  /** Known before anything is read: two maps are compared, or no population is published at the level. */
  private readonly blocked = computed(() => {
    if (this.swipe.on()) {
      return $localize`:Why the places of a map cannot be drawn as circles sized by their people while two maps are compared@@exploreUx.draw.offSplit:Close the split map to draw places by their people.`;
    }
    return this.nearest()?.candidates.length === 0 ? this.nothing() : null;
  });
  private readonly nothing = computed(() => {
    const places = this.words.placesNoun();
    return $localize`:Why the places of a map cannot be drawn as circles sized by their people; places is a plural such as counties@@exploreUx.draw.offNoPeople:The population or the position of the ${places}:places: on this map is not published.`;
  });

  private readonly wanted = computed(() => this.choice() === 'people' && this.blocked() === null);
  private readonly request = linkedSignal<
    { readonly nearest: PopulationRequest | undefined; readonly playing: boolean },
    PopulationRequest | undefined
  >({
    source: () => ({
      nearest: this.wanted() && this.selection.levelSettled() ? this.nearest() : undefined,
      playing: this.values.playing(),
    }),
    computation: ({ nearest, playing }, previous) => heldRequest(previous?.value, nearest, playing),
  });
  private readonly population = rxResource({
    params: () => this.request(),
    stream: ({ params }) =>
      countedPopulation(
        this.observations,
        params.candidates,
        params.level,
        params.placeIds,
        params.period,
      ),
  });
  private readonly centres = rxResource({
    params: () => this.request()?.level,
    stream: ({ params }) => levelCentres(this.geography, this.catalog, params),
  });
  readonly loading = computed(() => this.population.isLoading() || this.centres.isLoading());
  readonly failed = computed(() => !!this.population.error() || !!this.centres.error());

  /** The circles of the figures read; undefined while they load. */
  private readonly current = computed<DrawnCircles | null | undefined>(() => {
    if (!this.request() || this.failed()) {
      return null;
    }
    const population = valueOf(this.population);
    const centres = valueOf(this.centres);
    if (population === null) {
      return null;
    }
    if (!population || !centres) {
      return undefined;
    }
    const places = [...population.values].flatMap(([id, people]) => {
      const at = centres.get(id);
      return at ? [{ id, at, people }] : [];
    });
    const unit = circleUnit(
      [...population.values.values()].reduce((sum, n) => sum + n, 0),
      this.catalog.country()?.bbox ?? null,
    );
    const who = peopleText(population);
    const describe = (id: string) => {
      const people = population.values.get(id);
      return people === undefined ? null : `${who}: ${formatNumber(people)}`;
    };
    return places.length > 0 && unit > 0
      ? { population, circles: { places, unit, describe } }
      : null;
  });
  /** Why "People" cannot be chosen, in words; null when it can. */
  readonly unavailable = computed(
    () =>
      this.blocked() ??
      (this.request() && !this.failed() && this.current() === null ? this.nothing() : null),
  );
  /** What the switch shows. */
  readonly mode = computed<DrawMode>(() => (this.unavailable() ? 'areas' : this.choice()));

  /** The circles stay while the next period's people load, but never those of another level's places. */
  private readonly drawn = linkedSignal<
    { readonly now: DrawnCircles | null | undefined; readonly level: string | null },
    { readonly value: DrawnCircles | null; readonly level: string | null }
  >({
    source: () => ({ now: this.current(), level: this.selection.mapLevel() }),
    computation: ({ now, level }, previous) => ({
      level,
      value:
        now ?? (now === undefined && previous?.value.level === level ? previous.value.value : null),
    }),
  });
  /** What the map draws as circles; null: areas. */
  readonly circles = computed<MapCircles | null>(() => this.drawn().value?.circles ?? null);
  private readonly drawnPopulation = computed(() => this.drawn().value?.population ?? null);

  // ── What the circles say ──
  /** "Circle area: residents, 2021". */
  readonly title = computed(() => {
    const population = this.drawnPopulation();
    return population
      ? $localize`:Before the size legend of a map that draws places as circles; people says whom they count and when, e.g. residents, 2021@@exploreUx.draw.title:Circle area: ${lowerFirst(peopleText(population))}:people:`
      : '';
  });
  readonly sizes = computed(() => this.sizesTo(LEGEND_RADIUS));
  readonly notes = computed<readonly string[]>(() => {
    const drawn = this.drawn().value;
    const zoom = this.zoom();
    const period = this.selection.selectedPeriod();
    if (!drawn) {
      return [];
    }
    const { circles, population } = drawn;
    const notes: (string | null)[] = [
      period ? otherYearText(population, period, this.values.playing()) : null,
    ];
    if (zoom !== null) {
      const least = roundUp(smallestTrue(circles.unit, zoom));
      if (circles.places.some((p) => p.people < least)) {
        notes.push(
          $localize`:Under the size legend of a map of circles; people is a rounded number@@exploreUx.draw.smallest:Places under about ${formatNumber(least)}:people: people are drawn larger than to scale, so that they can be seen.`,
        );
      }
    }
    const without = this.selection.placeIds().size - circles.places.length;
    if (without > 0) {
      notes.push(
        $localize`:Under the size legend of a map of circles; count is how many places have none@@exploreUx.draw.without:Without a circle, as their population or position is not known: ${formatNumber(without)}:count:.`,
      );
    }
    const flags = flagsText(population.flags);
    if (flags) {
      notes.push(
        $localize`:Under the size legend of a map of circles, the source's marks on its population figures, each with how many places have it@@exploreUx.draw.flags:Population figures with a flag: ${flags}:flags:.`,
      );
    }
    return notes.filter((note): note is string => note !== null);
  });
  /** Who publishes the people and the places' middles; none while the map draws areas. */
  readonly sources = computed<readonly SourceInfo[]>(() => {
    const population = this.drawnPopulation();
    const level = this.selection.mapLevel();
    return population && level
      ? uniqueSources([
          ...this.catalog.sources(population.source.dataset.sourceIds),
          ...centreSources(this.catalog, level),
        ])
      : [];
  });
  /** The size legend under a downloaded image of the map; null while it draws areas. */
  readonly imageLayer = computed<FooterLayer | null>(() =>
    this.circles()
      ? {
          title: this.title(),
          marks: this.sizesTo(MARK_SIDE / 2).map(({ people, radius }) => ({
            shape: 'ring',
            color: MAP_INK.line,
            radius,
            label: formatNumber(people),
          })),
          notes: this.notes(),
        }
      : null,
  );

  choose(mode: DrawMode): void {
    this.choice.set(mode);
  }

  private sizesTo(most: number) {
    const circles = this.circles();
    const zoom = this.zoom();
    return circles && zoom !== null ? sizeLegend(circles, zoom, most) : [];
  }
}

/** Each source once. */
export function uniqueSources(sources: readonly SourceInfo[]): SourceInfo[] {
  return [...new Map(sources.map((s) => [s.id, s])).values()];
}

/** A number rounded up to two digits that count: 1,834 → 1,900. */
function roundUp(value: number): number {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(value, 1))) - 1);
  return Math.ceil(value / step) * step;
}
