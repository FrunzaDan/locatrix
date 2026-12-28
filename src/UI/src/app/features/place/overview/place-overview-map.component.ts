import {
  ChangeDetectionStrategy,
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { take } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { defaultPeriod, kindLabel, withKindLabel } from '../../../core/data/indicator-kind';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { MAP_INK, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { IndicatorRef } from '../../../interfaces/catalog';
import { Bounds, GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { splitCoverageGaps, withCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { ValueFlag } from '../../../shared/analytics/flags';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { PlayScale } from '../../../shared/analytics/period-range';
import { PUBLISHED, publishedValues, ViewedValues } from '../../../shared/analytics/value-view';
import {
  PlaySubject,
  periodPlay,
  samePlaySubject,
} from '../../../shared/ui/period-player/period-play';
import { PeriodPlayerComponent } from '../../../shared/ui/period-player/period-player.component';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import {
  indicatorScale,
  quantileScale,
  ScaleReference,
  unrankedIds,
} from '../../../shared/colour/color-scale';
import { traitFormat, rankDirection } from '../../../shared/indicators/indicator-traits';
import { mapAttribution } from '../../../shared/map/attribution';
import { BasemapService } from '../../../shared/map/basemap.service';
import {
  ChoroplethMapComponent,
  MapTileBoundaries,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import { featureBounds } from '../../../shared/map/geometry';
import { exploreLink, godsEyeLink, placeLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { compactLegend } from '../../../shared/colour/compact-legend';
import { neighbourhoodBox, sameBox } from './place-overview-map';
import { heldFrame, periodShown, prefetchPeriod } from './place-overview-time';
import { SamePageMorphDirective } from '../../../shared/ui/view-transition/view-transition.directives';
import { PlaceNames } from '../../../shared/geography/place-names';

/** What the map draws for one period: its values, and what they were worked out from. */
interface Frame {
  /** The indicator and level it belongs to: a frame is never held across another indicator. */
  readonly key: string;
  readonly period: string;
  readonly index: ObservationIndex;
  readonly viewed: ViewedValues;
}

/** Fill strength without an indicator: the places are outlines over the basemap, a little tinted under the pointer. */
const OUTLINE_ONLY_OPACITY = 0.12;
/** Padding of the frame on the map, in pixels (as the map's own first frame). */
const FRAME_PADDING = 24;
/** Closest zoom when the camera flies to a place (a small town still shows the places around it). */
const FRAME_MAX_ZOOM = 12;

/**
 * The place page's overview map (2026-12-09): one place among the places of its level around it, coloured by one
 * indicator (its latest period, the scale Explore uses: against the country's value or the average, red only for
 * worse) or, without one, outlines with the place picked out. Clicking another place opens its page (keeping
 * `keepQuery`); the map's keys work as everywhere (N / P walk the places here, Enter opens the one under the centre
 * mark). Under it: what colours the map, a one-line legend, the sources and links to God's Eye and Explore.
 * Boundaries load like the embed's (`/embed/map`): vector tiles when the level has them, else GeoJSON.
 */
@Component({
  selector: 'lx-place-overview-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SamePageMorphDirective,
    ChoroplethMapComponent,
    IconComponent,
    PeriodPlayerComponent,
    RouterLink,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './place-overview-map.component.html',
  styleUrl: './place-overview-map.component.scss',
})
export class PlaceOverviewMapComponent {
  readonly place = input.required<GeoEntity>();
  /** Indicator to colour the places with; null = no colours, just outlines with the place highlighted. */
  readonly indicator = input<{ datasetId: string; indicatorId: string } | null>(null);
  /** Query params kept when the reader clicks another place (the page passes { tab: 'overview' }). */
  readonly keepQuery = input<Record<string, string>>({});
  /** The map is out of sight (scrolled away, another tab): a play under way pauses. */
  readonly suspended = input(false);
  /**
   * The values the map is coloured with (every place of the level, latest period) and its colours, so the page can compare the place
   * with its neighbours without loading them again; an empty map while there are none.
   */
  readonly valuesShown = output<{
    readonly period: string | null;
    readonly values: ReadonlyMap<string, number>;
    readonly colorFor: (value: number) => string;
    /** What the colours compare with (the country's value of the period shown, the average, a cited target). */
    readonly reference?: ScaleReference;
    /** The places that get no position in words (coverage gaps, small groups). */
    readonly unranked?: ReadonlySet<string>;
    /** A place's flag on its value (provisional, a coverage gap). */
    readonly flag: (id: string) => ValueFlag | null;
    /** The values are on their way: none yet is not the same as none published. */
    readonly loading: boolean;
  }>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly router = inject(Router);
  private readonly theme = inject(COLOR_THEME);
  private readonly config = inject(APP_CONFIG);
  protected readonly basemapStyle = inject(BasemapService).styleOf(() => this.config.basemaps[0]);

  private readonly map = viewChild(ChoroplethMapComponent);
  protected readonly inView = signal(true);

  constructor() {
    // A play pauses once the map has scrolled out of sight (nothing to watch, and the frames load for nothing).
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined') {
        return;
      }
      const watcher = new IntersectionObserver((entries) =>
        this.inView.set(entries.at(-1)?.isIntersecting ?? true),
      );
      watcher.observe(host.nativeElement);
      destroyRef.onDestroy(() => watcher.disconnect());
    });
    effect(() => {
      const values = this.values();
      const period = this.coloured() ? (this.shownPeriod() ?? null) : null;
      const { colorFor, reference } = this.scale();
      const unranked = unrankedIds(this.scale());
      const viewed = this.viewed();
      const flag = (id: string) => viewed?.flag(id) ?? null;
      const loading = this.loading();
      untracked(() =>
        this.valuesShown.emit({ period, values, colorFor, reference, unranked, flag, loading }),
      );
    });
    // Fetch the period after the one shown while the reader looks (the next step is then at once); one at a time.
    effect(() => {
      const next = prefetchPeriod(this.periods(), this.period());
      const outline = valueOf(this.outline);
      const id = this.option()?.dataset.id;
      const request = next ? yearsRequest(outline, id, [next]) : undefined;
      if (request && !this.index.isLoading() && this.viewed()) {
        untracked(() =>
          this.observations
            .request(request)
            .pipe(take(1))
            .subscribe({ error: () => undefined }),
        );
      }
    });
    // A new place (the reader opened a neighbour) or a step with N / P: the camera flies to its neighbourhood. The
    // map's first frame is its `bbox`; before the map exists `fitBox` does nothing.
    effect(() => {
      const frame = this.frame();
      const map = this.map();
      if (frame && map) {
        untracked(() => map.fitBox(frame, FRAME_PADDING, FRAME_MAX_ZOOM));
      }
    });
  }

  /** The place's level when it has boundaries; null otherwise (nothing is drawn). */
  protected readonly level = computed<GeoLevel | null>(() => {
    const level = this.place().level;
    return this.catalog.boundaryLevels().includes(level) ? level : null;
  });
  private readonly places = computed(() => {
    const level = this.level();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly placeIds = computed(() => new Set(this.places().map((p) => p.id)));

  // Boundaries, as the embed: vector tiles when the level has them (unless they failed), else the GeoJSON.
  private readonly tilesFailed = linkedSignal({ source: this.level, computation: () => false });
  private readonly tiles = computed<MapTileBoundaries | null>(() => {
    const level = this.level();
    const tiles = level && !this.tilesFailed() ? this.catalog.boundaryTiles(level) : undefined;
    return tiles
      ? {
          url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
          layer: tiles.layer,
          ids: this.places().map((p) => p.id),
        }
      : null;
  });
  private readonly boundaries = rxResource({
    params: () => (this.tiles() ? undefined : (this.level() ?? undefined)),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  /** Each place's box at a tiled level (the bounds file), as the place page's other parts frame a place. */
  private readonly bounds = rxResource({
    params: () => (this.tiles() ? (this.level() ?? undefined) : undefined),
    stream: ({ params }) => this.geography.bounds(params),
  });
  protected readonly boundaryCollection = computed(() => this.tiles() ?? valueOf(this.boundaries));

  /** A place's box (from the bounds file when tiled, else from its polygon); null before they load. */
  private readonly boxOf = computed<((id: string) => Bounds | null) | null>(() => {
    if (this.tiles()) {
      const file = valueOf(this.bounds);
      return file ? (id) => file.bounds[id] ?? null : null;
    }
    const collection = valueOf(this.boundaries);
    if (!collection) {
      return null;
    }
    const features = new Map(collection.features.map((f) => [f.id, f]));
    return (id) => {
      const feature = features.get(id);
      return feature ? featureBounds(feature) : null;
    };
  });

  /** The place the map is about: the page's place, or the one the reader stepped to with N / P. */
  protected readonly focusId = linkedSignal(() => this.place().id);
  /** The camera's frame: the place and its neighbours; the country when the place has no box. */
  protected readonly frame = computed<Bounds | null>(
    () => {
      const boxOf = this.boxOf();
      if (!boxOf) {
        return null;
      }
      const box = boxOf(this.focusId());
      return box ? neighbourhoodBox(box) : (this.catalog.country()?.bbox ?? null);
    },
    { equal: sameBox },
  );

  // The indicator: its latest period at the place's level, as Explore shows it by default.
  /** The indicator asked for, whatever its levels; undefined when none or unknown to the catalog. */
  private readonly asked = computed(() => {
    const ref = this.indicator();
    return ref ? this.catalog.indicatorOption(ref) : undefined;
  });
  /** The indicator, when its dataset has values at the place's level. */
  /** What the map's ranks follow: none for a total (ADR-0097). */
  protected readonly ranksBy = computed(() => rankDirection(this.option()?.indicator));
  protected readonly option = computed(() => {
    const option = this.asked();
    const level = this.level();
    return option && level && option.dataset.geoLevels.includes(level) ? option : undefined;
  });
  private readonly ref = computed<IndicatorRef | null>(() => {
    const option = this.option();
    return option ? { datasetId: option.dataset.id, indicatorId: option.indicator.id } : null;
  });
  private readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The indicator's periods at the level, latest first. */
  private readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    const level = this.level();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  });
  /** The period the reader or a play picked; the indicator's default again for another indicator or level. */
  private readonly picked = linkedSignal<string, string | undefined>({
    source: () => `${this.ref()?.datasetId}/${this.ref()?.indicatorId}/${this.level()}`,
    computation: () => undefined,
  });
  /** The period asked for (the latest published by default); `shownPeriod` is the one drawn. */
  protected readonly period = computed(() =>
    periodShown(
      this.periods(),
      this.picked(),
      defaultPeriod(this.periods(), this.option()?.indicator, this.periods()[0]),
    ),
  );
  private readonly request = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.period()]),
    { equal: sameYearsRequest },
  );
  private readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  private readonly frameKey = computed(() => {
    const ref = this.ref();
    return ref ? `${ref.datasetId}/${ref.indicatorId}/${this.level()}` : null;
  });
  private readonly current = computed<Frame | null>(() => {
    const option = this.option();
    const level = this.level();
    const period = this.period();
    const key = this.frameKey();
    const index = valueOf(this.index);
    if (!option || !level || !period || !key || !index || index.datasetId !== option.dataset.id) {
      return null;
    }
    const subject = { dataset: option.dataset, indicator: option.indicator, level, period };
    const viewed = publishedValues({
      ...subject,
      countryCode: this.geography.countryCode,
      placeIds: this.placeIds(),
      index,
      extra: new Map(),
      context: { subject, periods: this.periods(), datasets: this.catalog.datasets() },
    });
    return { key, period, index, viewed };
  });
  /** What is drawn: the period asked for once loaded; the last one of the same indicator meanwhile (no flicker). */
  private readonly frame_ = linkedSignal<
    { readonly next: Frame | null; readonly key: string | null },
    Frame | null
  >({
    source: () => ({ next: this.current(), key: this.frameKey() }),
    computation: (source, previous) => heldFrame(source.next, previous?.value, source.key),
  });
  private readonly viewed = computed(() => this.frame_()?.viewed ?? null);
  /** The period of the values drawn (it trails `period` while the next one loads). */
  protected readonly shownPeriod = computed(() => this.frame_()?.period);
  /** A step is loading under the map: the last period stays drawn and a small spinner says so. */
  protected readonly stepping = computed(
    () => !!this.frame_() && (this.index.isLoading() || this.shownPeriod() !== this.period()),
  );

  // Time: a period control under the map, playing through the indicator's published periods at the level.
  /** One colour scale over the range of a play, so a colour means the same value in every frame (as Explore). */
  protected readonly playScale = signal<PlayScale | null>(null);
  private readonly periodPlay = periodPlay();
  private readonly playSubject = computed<PlaySubject | null>(
    () => {
      const option = this.option();
      const level = this.level();
      return option && level && this.coloured()
        ? {
            context: {
              subject: { dataset: option.dataset, indicator: option.indicator, level, period: '' },
              periods: this.periods(),
              datasets: this.catalog.datasets(),
            },
            view: PUBLISHED,
            placeIds: this.placeIds(),
            countryCode: this.geography.countryCode,
            countryName: this.geography.country()?.name ?? '',
          }
        : null;
    },
    { equal: samePlaySubject },
  );
  protected readonly playPrepare = computed(() => {
    const subject = this.playSubject();
    return subject ? this.periodPlay(subject) : null;
  });
  /** The period list the player steps through (latest first). */
  protected readonly timePeriods = computed(() => (this.coloured() ? this.periods() : []));
  protected readonly playBusy = computed(() => this.index.isLoading());
  protected pickPeriod(period: string): void {
    this.picked.set(period);
  }
  protected readonly values = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );
  /** Whether the map is coloured: an indicator with values at this level. */
  protected readonly coloured = computed(() => this.values().size > 0);
  protected readonly scale = computed(() => {
    const option = this.option();
    const viewed = this.viewed();
    if (!option || !viewed) {
      return quantileScale([]);
    }
    const indicator = option.indicator;
    const measured = splitCoverageGaps(
      this.values(),
      this.frame_()?.index,
      option.dataset,
      indicator.id,
      this.shownPeriod(),
    );
    const fixed = this.playScale();
    return withCoverageGaps(
      indicatorScale(
        fixed?.values ?? [...measured.measured.values()],
        {
          direction: indicator.direction,
          aggregation: indicator.aggregation,
          // Sensitive, categorical and money indicators (ADR-0048, ADR-0046).
          sensitivity: indicator.sensitivity,
          categories: indicator.categories,
          moneyBasis: indicator.moneyBasis,
          ...(indicator.reference ? { reference: indicator.reference } : {}),
        },
        fixed?.reference ?? {
          value: viewed.countryValue,
          label: this.geography.country()?.name ?? '',
        },
        this.shownPeriod(),
      ),
      measured,
    );
  });
  protected readonly format = computed(() => {
    const indicator = this.option()?.indicator;
    // A categorical value prints its label (ADR-0048).
    return traitFormat(indicator, (v: number) =>
      formatValue(v, indicator?.unit ?? '', indicator?.decimals ?? 0),
    );
  });
  protected readonly flagOf = computed(() => {
    const viewed = this.viewed();
    return (id: string) => viewed?.flag(id)?.label ?? null;
  });
  protected readonly kindNote = computed(() => kindLabel(this.option()?.indicator));
  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);

  /** The one-line legend under the map; null when the map is not coloured. */
  protected readonly legend = computed(() =>
    this.coloured() ? compactLegend(this.scale(), this.format()) : null,
  );
  /** A colour as the map draws it in the current theme. */
  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }

  private readonly indicatorName = computed(() => {
    const option = this.option();
    return option ? withKindLabel(option.indicator.name, option.indicator) : '';
  });
  private readonly levelsInText = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.level())),
  );
  protected readonly legendTitle = computed(() =>
    this.coloured() ? `${this.indicatorName()}, ${formatPeriod(this.shownPeriod())}` : '',
  );

  /** What colours the map, under it. */
  protected readonly caption = computed(() => {
    const name = this.place().name;
    if (this.coloured()) {
      const indicator = this.indicatorName();
      const period = formatPeriod(this.shownPeriod());
      return $localize`:Under a place's overview map; indicator is the indicator colouring the map, period its period@@placeMap.caption.coloured:Coloured by ${indicator}:indicator: (${period}:period:)`;
    }
    const places = this.catalog.levelPlural(this.level());
    return $localize`:Under a place's overview map without colours; places is the plural of the place's level (Counties), place the place's name@@placeMap.caption.around:${places}:places: around ${name}:place:`;
  });
  /** Said when the page asked for an indicator the map cannot show here. */
  protected readonly noValues = computed(() => {
    const asked = this.asked();
    if (!asked || this.loading() || this.coloured()) {
      return null;
    }
    const indicator = withKindLabel(asked.indicator.name, asked.indicator);
    const level = lowerFirst(this.catalog.levelName(this.level()));
    return $localize`:Under a place's overview map when its indicator has no values at the place's level; indicator is its name, level the level's name in lower case@@placeMap.caption.noValues:${indicator}:indicator: has no values by ${level}:level:, so the map is not coloured.`;
  });
  protected readonly mapLabel = computed(() => {
    const name = this.place().name;
    const places = this.levelsInText();
    if (this.coloured()) {
      const indicator = this.indicatorName();
      return $localize`:Accessible name of a place's overview map; place is the place's name, places the plural of its level in lower case, indicator the indicator colouring it@@placeMap.map.labelColoured:Map of ${name}:place: and the ${places}:places: around it, coloured by ${indicator}:indicator:`;
    }
    return $localize`:Accessible name of a place's overview map without colours; place is the place's name, places the plural of its level in lower case@@placeMap.map.label:Map of ${name}:place: and the ${places}:places: around it`;
  });
  protected readonly attribution = computed(() => {
    const level = this.level();
    const own = (level && this.catalog.boundarySource(level)?.attribution) || '';
    return mapAttribution(own, this.coloured() ? [this.option()?.dataset] : [], (ids) =>
      this.catalog.sources(ids),
    );
  });
  protected readonly sources = computed(() =>
    this.coloured() ? this.catalog.sources(this.option()?.dataset.sourceIds ?? []) : [],
  );
  protected readonly fillOpacity = computed(() => (this.coloured() ? 0.88 : OUTLINE_ONLY_OPACITY));
  protected readonly outlineColor = computed(() =>
    this.coloured() ? MAP_INK.separator : MAP_INK.line,
  );

  /** God's Eye with this place selected (and filled with the indicator, in the period drawn, when the map is coloured). */
  protected readonly godsEye = computed(() =>
    godsEyeLink(this.coloured() ? this.ref() : null, {
      period: this.shownPeriod(),
      place: this.place().id,
    }),
  );
  /** Explore with the indicator at the place's level in the period drawn, the place selected; null when the map is not coloured. */
  protected readonly explore = computed(() => {
    const ref = this.ref();
    return ref && this.coloured()
      ? exploreLink(ref, {
          level: this.level(),
          period: this.shownPeriod(),
          place: this.place().id,
        })
      : null;
  });

  protected readonly loading = computed(
    () =>
      !this.catalog.catalog() ||
      this.geography.entities().length === 0 ||
      this.boundaries.isLoading() ||
      this.bounds.isLoading() ||
      this.outline.isLoading() ||
      (this.index.isLoading() && !this.frame_()) ||
      (!!this.option() && !this.failed() && !this.viewed() && this.periods().length > 0),
  );
  protected readonly failed = computed(
    () =>
      !!this.boundaries.error() ||
      !!this.bounds.error() ||
      !!this.outline.error() ||
      !!this.index.error(),
  );

  /** A click on a place (or Enter on the focused map): its page, keeping the page's query. */
  protected open(id: string): void {
    if (id === this.place().id) {
      this.focusId.set(id);
      return;
    }
    void this.router.navigate(placeLink(id).commands, { queryParams: this.keepQuery() });
  }

  /** N / P on the focused map: the map picks out that place and flies to it; Enter then opens it. */
  protected step(id: string): void {
    this.focusId.set(id);
  }

  /** "Reset view": back to the page's place. */
  protected reset(): void {
    const frame = this.frame();
    this.focusId.set(this.place().id);
    const same = this.frame();
    // The same place: the frame does not change, so the effect does not fly; fly here.
    if (frame && same && sameBox(frame, same)) {
      this.map()?.fitBox(same, FRAME_PADDING, FRAME_MAX_ZOOM);
    }
  }

  /** The level's tiles could not be read: the GeoJSON instead (as Explore). */
  protected tilesBroken(): void {
    this.tilesFailed.set(true);
  }
}
