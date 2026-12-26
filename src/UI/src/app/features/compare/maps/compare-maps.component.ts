import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { Router } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { defaultPeriod, kindLabel, withKindLabel } from '../../../core/data/indicator-kind';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { currentDatasetId, formerIds, NO_FORMER_IDS } from '../../../core/ids/former-ids';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { MAP_INK } from '../../../core/theme/palette';
import { parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { splitCoverageGaps, withCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { publishedValues, ViewedValues } from '../../../shared/analytics/value-view';
import { indicatorScale, quantileScale } from '../../../shared/colour/color-scale';
import { PlaceNames } from '../../../shared/geography/place-names';
import { featuredFirst, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { rankDirection, traitFormat } from '../../../shared/indicators/indicator-traits';
import { mapAttribution } from '../../../shared/map/attribution';
import { BasemapService } from '../../../shared/map/basemap.service';
import {
  ChoroplethMapComponent,
  MapBoundaries,
  MapOverlay,
  MapTileBoundaries,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import { levelBoxes } from '../../../shared/map/geometry';
import { idsByLevel, levelsWithValues } from '../../../shared/map/map-levels';
import { MapHighlight } from '../../../shared/map/map-highlight';
import { MapLegendComponent } from '../../../shared/map/map-legend/map-legend.component';
import { placeBounds } from '../../../shared/map/place-bounds';
import { LinkNoticeComponent } from '../../../shared/ui/link-notice/link-notice.component';
import { OpenInComponent } from '../../../shared/ui/open-in/open-in.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { placeLink } from '../../../shared/url/app-links';
import { CompareMapQuery, compareMapLevel, levelsInside, placeFrame } from './compare-maps';

/** A compared place as the page names it. */
export interface ComparedPlace {
  readonly id: string;
  readonly letter: string;
  /** Its name, with the parent's when another place has the same. */
  readonly label: string;
}

/** Padding of a framed place on its map, in pixels (as the map's own first frame). */
const FRAME_PADDING = 24;
const FRAME_MAX_ZOOM = 14;

/**
 * The compared places next to each other on the map: one map each, framed on its place, all with the same indicator,
 * period and colour scale (that of every place of the level, as in Explore, so a colour means the same everywhere).
 * "Move together": every map is linked to the first (`cameraPartner`, relative), so a drag or a zoom of one moves the
 * others by as much, each around its own place. The page draws this only once it scrolls into view (`@defer`).
 */
@Component({
  selector: 'lx-compare-maps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    ChoroplethMapComponent,
    IndicatorSelectComponent,
    LinkNoticeComponent,
    MapLegendComponent,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSlideToggle,
    OpenInComponent,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './compare-maps.component.html',
  styleUrl: './compare-maps.component.scss',
})
export class CompareMapsComponent {
  /** The compared places, all of one level. */
  readonly places = input.required<readonly GeoEntity[]>();
  readonly names = input.required<readonly ComparedPlace[]>();
  /** The address's `map`, `mlevel` and `mperiod`. */
  readonly indicator = input<string | null | undefined>();
  readonly level = input<string | null | undefined>();
  readonly period = input<string | null | undefined>();
  /** What the reader chose, for the address. */
  readonly changed = output<Partial<CompareMapQuery>>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly config = inject(APP_CONFIG);
  protected readonly basemapStyle = inject(BasemapService).styleOf(() => this.config.basemaps[0]);

  // ── The indicator, the level and the period ──
  private readonly placeLevel = computed(() => this.places()[0]?.level ?? null);
  private readonly insideLevels = computed(() => {
    const level = this.placeLevel();
    return level ? levelsInside(level, this.catalog.boundaryLevels()) : [];
  });
  protected readonly groups = computed(() =>
    groupIndicators(this.catalog.indicatorOptions(), this.insideLevels()),
  );
  private readonly keys = computed(() => this.groups().flatMap((g) => g.items.map((i) => i.value)));
  /** The indicator the address names, by its current id (ADR-0063). */
  private readonly askedKey = computed(() => {
    const key = this.indicator();
    const ref = key ? parseIndicatorKey(key) : null;
    const catalog = this.catalog.catalog();
    const ids = catalog ? formerIds(catalog) : NO_FORMER_IDS;
    return ref ? `${currentDatasetId(ids, ref.datasetId)}/${ref.indicatorId}` : key || null;
  });
  /** The indicator asked for, else the country's first featured one offered here (never by id). */
  protected readonly key = computed(() => {
    const asked = this.askedKey();
    const keys = this.keys();
    if (asked && keys.includes(asked)) {
      return asked;
    }
    const featured = this.catalog.featured();
    return (
      featuredFirst(keys, [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])], (k) =>
        this.catalog.indicatorOption(parseIndicatorKey(k)),
      )[0] ?? null
    );
  });
  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.key() ?? '')),
  );
  private readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  private readonly ids = computed(() => idsByLevel(this.geography.entities()));
  /** The levels the indicator has values at; undefined while loading. */
  private readonly valueLevels = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    return outline && option && outline.datasetId === option.dataset.id
      ? levelsWithValues(outline, option.indicator.id, this.insideLevels(), this.ids())
      : undefined;
  });
  protected readonly levelChoices = computed(() =>
    (this.valueLevels() ?? []).map((id) => ({ id, name: this.catalog.levelPlural(id) })),
  );
  /** The level drawn; null while it is not known, or when the indicator has values at none. */
  protected readonly mapLevel = computed(() =>
    compareMapLevel(this.level(), this.insideLevels(), this.valueLevels() ?? []),
  );
  private readonly levelIds = computed(
    (): ReadonlySet<string> => this.ids().get(this.mapLevel() ?? '') ?? new Set(),
  );
  private readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    const level = this.mapLevel();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? outline.periods(option.indicator.id, level, this.levelIds()).slice().reverse()
      : [];
  });
  protected readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ label: formatPeriod(p), value: p })),
  );
  protected readonly shownPeriod = computed(() => {
    const asked = this.period();
    const periods = this.periods();
    return asked && periods.includes(asked)
      ? asked
      : defaultPeriod(periods, this.option()?.indicator, periods[0]);
  });

  /** What the address asked for and the maps cannot show, until dismissed. */
  private readonly problems = computed<readonly string[]>(
    () => {
      const option = this.option();
      const outline = valueOf(this.outline);
      if (!option || !outline || this.valueLevels() === undefined) {
        return [];
      }
      const said: string[] = [];
      const asked = this.askedKey();
      const name = option.indicator.name;
      if (asked && asked !== this.key()) {
        said.push(
          $localize`:Link notice of the Compare page's maps; the indicator from the link is not one they can show@@comparePage.maps.badIndicator:“${asked}:id:” is not a value these maps can show; showing ${name}:indicator:.`,
        );
      }
      const level = this.level();
      const shown = this.mapLevel();
      if (level && shown && level !== shown) {
        const places = lowerFirst(this.catalog.levelPlural(shown));
        said.push(
          $localize`:Link notice of the Compare page's maps; the level from the link has no values; places is the plural of the level shown, in lower case@@comparePage.maps.badLevel:${name}:indicator: cannot be shown by “${level}:level:”; showing ${places}:places:.`,
        );
      }
      const period = this.period();
      const used = this.shownPeriod();
      if (period && used && period !== used) {
        said.push(
          $localize`:Link notice of the Compare page's maps; the indicator has no values for the period from the link@@comparePage.maps.badPeriod:${name}:indicator: has no values for “${period}:period:”; showing ${formatPeriod(used)}:shown:.`,
        );
      }
      return said;
    },
    { equal: (a, b) => a.join('\n') === b.join('\n') },
  );
  protected readonly notices = linkedSignal(() => this.problems());

  protected setIndicator(map: string): void {
    // Another indicator starts at its own level and latest period.
    this.changed.emit({ map, mlevel: null, mperiod: null });
  }
  protected setLevel(mlevel: string): void {
    this.changed.emit({ mlevel });
  }
  protected setPeriod(mperiod: string): void {
    this.changed.emit({ mperiod });
  }

  // ── The values and their one colour scale ──
  private readonly request = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.shownPeriod()]),
    { equal: sameYearsRequest },
  );
  private readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  private viewedAt(
    level: GeoLevel | null,
    placeIds: ReadonlySet<string>,
    periods: readonly string[],
  ): ViewedValues | null {
    const option = this.option();
    const period = this.shownPeriod();
    const index = valueOf(this.index);
    if (!option || !level || !period || !index || index.datasetId !== option.dataset.id) {
      return null;
    }
    const subject = { dataset: option.dataset, indicator: option.indicator, level, period };
    return publishedValues({
      ...subject,
      countryCode: this.geography.countryCode,
      placeIds,
      index,
      extra: new Map(),
      context: { subject, periods, datasets: this.catalog.datasets() },
    });
  }
  private readonly viewed = computed(() =>
    this.viewedAt(this.mapLevel(), this.levelIds(), this.periods()),
  );
  protected readonly values = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );
  private measuredOf(values: ReadonlyMap<string, number>) {
    const option = this.option();
    return splitCoverageGaps(
      values,
      valueOf(this.index),
      option?.dataset,
      option?.indicator.id,
      this.shownPeriod(),
    );
  }
  protected readonly scale = computed(() => {
    const indicator = this.option()?.indicator;
    const viewed = this.viewed();
    if (!indicator || !viewed) {
      return quantileScale([]);
    }
    const measured = this.measuredOf(this.values());
    return withCoverageGaps(
      indicatorScale(
        [...measured.measured.values()],
        {
          direction: indicator.direction,
          aggregation: indicator.aggregation,
          sensitivity: indicator.sensitivity,
          categories: indicator.categories,
          moneyBasis: indicator.moneyBasis,
          ...(indicator.reference ? { reference: indicator.reference } : {}),
        },
        { value: viewed.countryValue, label: this.geography.country()?.name ?? '' },
        this.shownPeriod(),
      ),
      measured,
    );
  });
  protected readonly format = computed(() => {
    const indicator = this.option()?.indicator;
    return traitFormat(indicator, (v: number) =>
      formatValue(v, indicator?.unit ?? '', indicator?.decimals ?? 0),
    );
  });
  protected readonly flagOf = computed(() => {
    const viewed = this.viewed();
    return (id: string) => viewed?.flag(id)?.label ?? null;
  });
  protected readonly ranksBy = computed(() => rankDirection(this.option()?.indicator));
  protected readonly kindNote = computed(() => kindLabel(this.option()?.indicator));
  /** Each compared place's own value of the period, as published; null when it has none. */
  private readonly ownValues = computed<ReadonlyMap<string, string>>(() => {
    const ids = new Set(this.places().map((p) => p.id));
    const viewed = this.viewedAt(this.placeLevel(), ids, this.periods());
    const format = this.format();
    return new Map(
      [...this.measuredOf(viewed?.values() ?? new Map()).measured].map(([id, v]) => [
        id,
        format(v),
      ]),
    );
  });

  // ── The boundaries ──
  private readonly failedTiles = signal<readonly GeoLevel[]>([]);
  private readonly tiles = computed<MapTileBoundaries | null>(() => {
    const level = this.mapLevel();
    const tiles = this.catalog.boundaryTiles(level);
    return level && tiles && !this.failedTiles().includes(level)
      ? {
          url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
          layer: tiles.layer,
          ids: [...this.levelIds()],
        }
      : null;
  });
  private readonly boundaries = rxResource({
    params: () => (this.tiles() ? undefined : (this.mapLevel() ?? undefined)),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly boundaryCollection = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaries),
  );
  /** The compared places' own outlines, over a finer fill. */
  private readonly outerBoundaries = rxResource({
    params: () => {
      const level = this.placeLevel();
      return level && this.mapLevel() && this.mapLevel() !== level ? level : undefined;
    },
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly overlay = computed<MapOverlay | null>(() => {
    const boundaries = valueOf(this.outerBoundaries);
    return boundaries
      ? {
          boundaries,
          color: MAP_INK.line,
          width: 1.2,
          attribution: this.attributionFor(this.placeLevel()),
        }
      : null;
  });
  /** The box of each place of the compared places' level. */
  private readonly boxes = rxResource({
    params: () => this.placeLevel() ?? undefined,
    stream: ({ params }) => levelBoxes(this.geography, this.catalog, params),
  });
  protected onBoundaryTilesFailed(url: string): void {
    const level = this.mapLevel();
    if (level && url === this.tiles()?.url) {
      this.failedTiles.update((levels) => [...levels, level]);
    }
  }

  // ── The maps ──
  /** Places picked out with N / P on a map, by the map's place; else the map's own place is. */
  private readonly picked = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly maps = computed(() => {
    const boxes = valueOf(this.boxes);
    const own = this.ownValues();
    const picked = this.picked();
    const around = this.mapLevel() === this.placeLevel();
    return boxes
      ? this.names().map((n) => {
          const box = boxes.get(n.id);
          return {
            ...n,
            box: box ? placeFrame(box, around) : null,
            value: own.get(n.id) ?? null,
            selected: picked.get(n.id) ?? n.id,
            ariaLabel: this.mapLabel(n.label),
          };
        })
      : [];
  });
  private readonly cards = viewChildren<ChoroplethMapComponent>('map');
  protected readonly together = signal(true);
  /** The maps still flying back to their places: they move on their own until each is there. */
  private readonly settling = signal<ReadonlySet<string>>(new Set());
  /** The map the others move with: the first. */
  protected readonly leader = computed(() =>
    this.together() && this.settling().size === 0 ? (this.cards()[0] ?? null) : null,
  );
  protected readonly highlight = signal<MapHighlight>(null);

  /** "Reset view" of one map: back to its place; together, every map to its own. */
  protected reset(id: string): void {
    const maps = this.maps();
    const back = this.together() ? maps : maps.filter((m) => m.id === id);
    const ids = new Set(back.map((m) => m.id));
    this.picked.update((p) => new Map([...p].filter(([map]) => !ids.has(map))));
    const flights = back.filter((m) => m.box);
    this.settling.set(new Set(flights.map((m) => m.id)));
    // Once the maps are unlinked: a linked one would stop the other's flight.
    afterNextRender(
      () => {
        for (const m of flights) {
          const card = this.cards()[maps.indexOf(m)];
          if (!card?.fitBox(m.box!, FRAME_PADDING, FRAME_MAX_ZOOM)) {
            this.arrived(m.id);
          }
        }
      },
      { injector: this.injector },
    );
  }
  /** A map stopped moving. */
  protected arrived(id: string): void {
    if (this.settling().has(id)) {
      this.settling.update((s) => new Set([...s].filter((x) => x !== id)));
    }
  }

  /** N / P on a map: picks out that place and brings it into view. */
  protected step(map: string, id: string): void {
    this.picked.update((p) => new Map(p).set(map, id));
    const level = this.mapLevel();
    if (!level) {
      return;
    }
    placeBounds(this.geography, level, this.boundaryCollection(), id).subscribe({
      next: (box) => {
        if (box && this.picked().get(map) === id) {
          const at = this.maps().findIndex((m) => m.id === map);
          this.cards()[at]?.fitBox(placeFrame(box, true), FRAME_PADDING, FRAME_MAX_ZOOM);
        }
      },
      error: () => undefined, // the place stays picked out; the camera does not move
    });
  }
  /** A click on a place opens its page at the value on the map. */
  protected open(id: string): void {
    const { commands, fragment } = placeLink(id, this.option()?.ref);
    void this.router.navigate(commands, { fragment });
  }

  // ── Words ──
  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);
  protected readonly hoverHint = $localize`:Last line of a place's hover card on the maps of the Compare page@@comparePage.maps.hint:Click to open its page`;
  protected readonly indicatorName = computed(() => {
    const indicator = this.option()?.indicator;
    return indicator ? withKindLabel(indicator.name, indicator) : '';
  });
  protected readonly periodText = computed(() => formatPeriod(this.shownPeriod()));
  protected readonly legendTitle = computed(() => `${this.indicatorName()}, ${this.periodText()}`);
  protected readonly placesNoun = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.mapLevel())),
  );
  private mapLabel(name: string): string {
    const places = this.placesNoun();
    const indicator = this.indicatorName();
    return $localize`:Accessible name of one of the maps of the Compare page; place is the place compared, places the plural of the level drawn in lower case, indicator what colours the map@@comparePage.maps.label:Map of ${name}:place:, ${places}:places: coloured by ${indicator}:indicator:`;
  }
  private attributionFor(level: GeoLevel | null): string {
    return (level && this.catalog.boundarySource(level)?.attribution) || '';
  }
  protected readonly attribution = computed(() =>
    mapAttribution(this.attributionFor(this.mapLevel()), [this.option()?.dataset], (ids) =>
      this.catalog.sources(ids),
    ),
  );
  protected readonly sources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );

  protected readonly failed = computed(
    () =>
      !!this.outline.error() ||
      !!this.index.error() ||
      !!this.boundaries.error() ||
      !!this.boxes.error(),
  );
  /** The maps wait for their places' boxes (a map opens on its place) and the first values. */
  protected readonly loading = computed(
    () =>
      !this.failed() &&
      (this.outline.isLoading() ||
        this.boxes.isLoading() ||
        this.boundaries.isLoading() ||
        this.index.isLoading()),
  );
  protected readonly empty = computed(
    () => !this.loading() && !this.failed() && this.values().size === 0,
  );
}
