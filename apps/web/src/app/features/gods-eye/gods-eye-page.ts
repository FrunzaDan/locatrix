import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { catchError, forkJoin, map, of } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config';
import { CatalogStore, IndicatorOption } from '../../data-access/catalog-store';
import { GeographyStore } from '../../data-access/geography-store';
import { ObservationStore } from '../../data-access/observation-store';
import { valueOf } from '../../data-access/resource-value';
import { ObservationIndex } from '../../domain/analytics/observation-index';
import { placeProfile } from '../../domain/analytics/place-profile';
import { DatasetInfo, parseIndicatorKey } from '../../domain/models/catalog';
import { BoundaryCollection, GeoEntity, GeoLevel } from '../../domain/models/geography';
import { ChoroplethMap, FitPadding, MapOverlay, MapView } from '../../shared/ui/choropleth-map';
import { MapLegend } from '../../shared/ui/map-legend';
import { Icon } from '../../shared/ui/icon';
import { SourceAttribution } from '../../shared/ui/source-attribution';
import { ViewState } from '../../shared/ui/view-state';
import { quantileScale } from '../../shared/util/color-scale';
import { formatPeriod, formatValue } from '../../shared/util/format';
import { featureBounds } from '../../shared/util/geometry';
import { fold, lowerFirst } from '../../shared/util/text';
import { DEFAULT_OPACITY, formatView, NO_LAYER, parseOpacity, parseView } from './map-url-state';
import { DossierGroup, DossierPlace, PlaceDossier } from './place-dossier';

const NARROW_QUERY = '(max-width: 960px)';
/** From this zoom on, the map shows the finer boundary level (municipalities) when there is one. */
export const DETAIL_ZOOM = 8;
const MAX_SUGGESTIONS = 30;
const DARK_LINE = '#3c4043';

interface LayerGroup {
  readonly label: string;
  readonly items: readonly { readonly label: string; readonly value: string }[];
}

/**
 * God's Eye (docs/research/05-gods-eye.md): one zoomable OpenStreetMap-based map with every published indicator as
 * a switchable fill layer, and a dossier with everything the datasets say about the selected place. Boundary levels,
 * layers and sources come from the catalog and the basemaps from APP_CONFIG; the whole state lives in the URL.
 *
 * With two boundary levels (counties and municipalities), the map fills the coarse level when zoomed out and the
 * fine level from {@link DETAIL_ZOOM}, if the layer's dataset is published at that level; the other level is drawn
 * as outlines on top. The fine boundaries are only downloaded once they are needed.
 */
@Component({
  selector: 'lx-gods-eye-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatAutocompleteModule,
    MatButton,
    MatIconButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInput,
    MatSelectModule,
    MatSlideToggle,
    MatSliderModule,
    ChoroplethMap,
    Icon,
    MapLegend,
    PlaceDossier,
    SourceAttribution,
    ViewState,
  ],
  templateUrl: './gods-eye-page.html',
  styleUrl: './gods-eye-page.scss',
})
export class GodsEyePage {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly basemaps = inject(APP_CONFIG).basemaps;

  /** Query params (router input binding), see map-url-state.ts. */
  readonly layer = input<string>();
  readonly period = input<string>();
  readonly place = input<string>();
  readonly basemap = input<string>();
  readonly borders = input<string>();
  readonly opacity = input<string>();
  readonly view = input<string>();

  private readonly map = viewChild(ChoroplethMap);
  private readonly narrow =
    typeof window !== 'undefined' && !!window.matchMedia?.(NARROW_QUERY).matches;

  protected readonly panelOpen = signal(!this.narrow);
  protected readonly percent = (value: number): string => `${Math.round(value * 100)}%`;

  // ── Boundary levels and zoom ─────────────────────────────────────────────
  private readonly boundaryLevels = computed<GeoLevel[]>(
    () =>
      this.catalog
        .country()
        ?.levels.filter((l) => l.hasBoundaries)
        .map((l) => l.id) ?? [],
  );
  /** Level filled when zoomed out (counties). */
  protected readonly coarseLevel = computed<GeoLevel | null>(
    () => this.boundaryLevels()[0] ?? null,
  );
  /** Level filled when zoomed in (municipalities), if the catalog publishes its boundaries. */
  protected readonly fineLevel = computed<GeoLevel | null>(() => this.boundaryLevels()[1] ?? null);

  protected readonly initialView = computed(() => parseView(this.view()));
  private readonly currentView = signal<MapView | null>(null);
  private readonly zoom = computed(() => (this.currentView() ?? this.initialView())?.zoom ?? 0);
  protected readonly detailed = computed(() => !!this.fineLevel() && this.zoom() >= DETAIL_ZOOM);

  protected readonly countryName = computed(
    () => this.geography.country()?.name ?? this.geography.countryCode,
  );

  // ── Fill layer ────────────────────────────────────────────────────────────
  private readonly layerOptions = computed<IndicatorOption[]>(() => {
    const levels = this.boundaryLevels();
    return this.catalog
      .indicatorOptions()
      .filter((o) => o.dataset.geoLevels.some((l) => levels.includes(l)));
  });

  /** Indicators grouped by dataset; datasets published at the fine level say so in their label. */
  protected readonly indicatorGroups = computed<LayerGroup[]>(() => {
    const fine = this.fineLevel();
    const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
    for (const o of this.layerOptions()) {
      const finer =
        fine && o.dataset.geoLevels.includes(fine) ? ` · by ${this.levelName(fine)}` : '';
      const group = groups.get(o.dataset.id) ?? { label: o.dataset.title + finer, items: [] };
      group.items.push({ label: o.indicator.name, value: o.key });
      groups.set(o.dataset.id, group);
    }
    return [...groups.values()];
  });

  /** Indicator on the map, or null for the basemap only. Defaults to the first published indicator. */
  protected readonly layerKey = linkedSignal<string | null>(() => {
    const requested = this.layer();
    if (requested === NO_LAYER) {
      return null;
    }
    const keys = this.layerOptions().map((o) => o.key);
    return requested && keys.includes(requested) ? requested : (keys[0] ?? null);
  });
  protected readonly layerSelectValue = computed(() => this.layerKey() ?? NO_LAYER);

  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.layerKey() ?? '')),
  );

  /** Level the current layer should be drawn at, given the zoom and the levels its dataset is published at. */
  private readonly wantedFillLevel = computed<GeoLevel | null>(() => {
    const coarse = this.coarseLevel();
    const fine = this.fineLevel();
    const dataset = this.option()?.dataset;
    if (!dataset) {
      return this.detailed() ? fine : coarse;
    }
    const hasFine = !!fine && dataset.geoLevels.includes(fine);
    const hasCoarse = !!coarse && dataset.geoLevels.includes(coarse);
    return (this.detailed() && hasFine) || !hasCoarse ? fine : coarse;
  });

  /** Set once the fine boundaries are needed; they are large, so they are not fetched before that. */
  private readonly fineWanted = signal(false);

  private readonly coarseBoundaries = rxResource({
    params: () => this.coarseLevel() ?? undefined,
    stream: ({ params }) => this.geography.boundaries(params),
  });
  private readonly fineBoundaries = rxResource({
    params: () => (this.fineWanted() ? (this.fineLevel() ?? undefined) : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  private readonly fineCollection = computed(() => valueOf(this.fineBoundaries));
  protected readonly fineLoading = this.fineBoundaries.isLoading;
  protected readonly fineFailed = computed(() => !!this.fineBoundaries.error());
  protected readonly boundaryError = computed(() => !!this.coarseBoundaries.error());

  /** Level actually filled: the wanted one, or the coarse one while the fine boundaries load (or failed). */
  protected readonly fillLevel = computed<GeoLevel | null>(() => {
    const wanted = this.wantedFillLevel();
    return wanted && wanted === this.fineLevel() && !this.fineCollection()
      ? this.coarseLevel()
      : wanted;
  });
  protected readonly fillCollection = computed<BoundaryCollection | undefined>(() =>
    this.fillLevel() === this.coarseLevel()
      ? valueOf(this.coarseBoundaries)
      : this.fineCollection(),
  );
  private readonly fillIsFine = computed(
    () => !!this.fineLevel() && this.fillLevel() === this.fineLevel(),
  );

  /** County borders over a municipality fill; thin municipality outlines over a county fill when zoomed in. */
  protected readonly overlay = computed<MapOverlay | null>(() => {
    if (!this.showBorders()) {
      return null;
    }
    const coarse = valueOf(this.coarseBoundaries);
    const fine = this.fineCollection();
    if (this.fillIsFine() && coarse) {
      return {
        boundaries: coarse,
        color: DARK_LINE,
        width: 1.4,
        attribution: this.attributionFor(this.coarseLevel()),
      };
    }
    if (!this.fillIsFine() && this.detailed() && fine) {
      return {
        boundaries: fine,
        color: this.layerKey() ? '#ffffff' : DARK_LINE,
        width: 0.4,
        attribution: this.attributionFor(this.fineLevel()),
      };
    }
    return null;
  });

  protected readonly index = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });

  private readonly fillPlaceIds = computed(() => {
    const level = this.fillLevel();
    return new Set(level ? this.geography.atLevel(level).map((p) => p.id) : []);
  });

  private readonly periods = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    if (!index || !option || index.datasetId !== option.dataset.id) {
      return [];
    }
    return index.periods(option.indicator.id, this.fillPlaceIds()).slice().reverse();
  });
  protected readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /** The URL's period if the layer has it, else the previous choice if still valid, else the latest. */
  protected readonly selectedPeriod = linkedSignal<
    { periods: string[]; requested: string | undefined },
    string | undefined
  >({
    source: () => ({ periods: this.periods(), requested: this.period() }),
    computation: ({ periods, requested }, previous) => {
      if (requested && periods.includes(requested)) {
        return requested;
      }
      if (previous?.value && periods.includes(previous.value)) {
        return previous.value;
      }
      return periods[0];
    },
  });

  protected readonly values = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.selectedPeriod();
    return index && option && period && index.datasetId === option.dataset.id
      ? index.valuesAt(option.indicator.id, period, this.fillPlaceIds())
      : new Map();
  });
  protected readonly scale = computed(() => quantileScale([...this.values().values()]));
  protected readonly formatFn = computed(() => {
    const option = this.option();
    return (v: number) =>
      formatValue(v, option?.indicator.unit ?? '', option?.indicator.decimals ?? 0);
  });
  protected readonly fillLevelName = computed(() => this.levelName(this.fillLevel()));
  protected readonly legendTitle = computed(() => {
    const o = this.option();
    return o
      ? `${o.indicator.name}, ${formatPeriod(this.selectedPeriod())}, by ${lowerFirst(this.fillLevelName())}`
      : '';
  });

  /** Explains why the map shows the level it shows. */
  protected readonly levelHint = computed<string | null>(() => {
    const fine = this.fineLevel();
    const dataset = this.option()?.dataset;
    if (!fine) {
      return null;
    }
    const fineName = lowerFirst(this.levelName(fine));
    if (this.wantedFillLevel() === fine && !this.fineCollection()) {
      return this.fineFailed()
        ? `${this.levelName(fine)} boundaries could not be loaded; showing ${lowerFirst(this.fillLevelName())}.`
        : null;
    }
    if (dataset && !dataset.geoLevels.includes(fine) && this.detailed()) {
      return `This dataset is published by ${lowerFirst(this.fillLevelName())} only.`;
    }
    if (!this.detailed() && (!dataset || dataset.geoLevels.includes(fine))) {
      return `Zoom in to see each ${fineName}.`;
    }
    return null;
  });

  // ── Overlays and basemap ─────────────────────────────────────────────────
  protected readonly showBorders = linkedSignal(() => this.borders() !== '0');
  protected readonly fillOpacity = linkedSignal(() => parseOpacity(this.opacity()));
  protected readonly basemapId = linkedSignal<string | null>(() => {
    const requested = this.basemap();
    return this.basemaps.some((b) => b.id === requested)
      ? (requested ?? null)
      : (this.basemaps[0]?.id ?? null);
  });
  protected readonly basemapOption = computed(() =>
    this.basemaps.find((b) => b.id === this.basemapId()),
  );
  protected readonly basemapStyleUrl = computed(() => this.basemapOption()?.styleUrl ?? null);
  protected readonly mapOpacity = computed(() => (this.layerKey() ? this.fillOpacity() : 0));
  /** White borders separate coloured areas; with no fill they need ink to be visible on the basemap. */
  protected readonly outlineColor = computed(() => (this.layerKey() ? '#ffffff' : DARK_LINE));
  protected readonly outlineWidth = computed(() => (this.fillIsFine() ? 0.5 : 1));

  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);

  protected readonly sources = computed(() => {
    const sources = this.catalog.sources(this.option()?.dataset.sourceIds ?? []);
    const levels = [this.fillLevel(), this.overlay() ? this.otherLevel(this.fillLevel()) : null];
    for (const level of levels) {
      const boundary = level ? this.catalog.boundarySource(level) : undefined;
      if (boundary && !sources.some((s) => s.id === boundary.id)) {
        sources.push(boundary);
      }
    }
    return sources;
  });
  protected readonly fillAttribution = computed(() => this.attributionFor(this.fillLevel()));

  // ── Search ────────────────────────────────────────────────────────────────
  protected readonly query = signal('');
  private readonly searchable = computed(() => {
    const levels = this.boundaryLevels();
    return this.geography
      .entities()
      .filter((e) => levels.includes(e.level))
      .map((e) => {
        const parent = e.level === this.fineLevel() ? this.geography.entity(e.parentId) : undefined;
        const detail = parent ? `${parent.name}` : this.levelName(e.level);
        return {
          id: e.id,
          name: e.name,
          detail,
          key: fold(e.name),
          coarse: e.level !== this.fineLevel(),
        };
      });
  });
  /** Places whose name starts with the query first (counties before municipalities), then other matches. */
  protected readonly suggestions = computed(() => {
    const q = fold(this.query().trim());
    if (!q) {
      return [];
    }
    const words = this.searchable().filter((s) => s.key.includes(q));
    const rank = (s: (typeof words)[number]) =>
      (s.key.startsWith(q) || s.key.includes(' ' + q) ? 0 : 2) + (s.coarse ? 0 : 1);
    return words
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ro'))
      .slice(0, MAX_SUGGESTIONS);
  });

  // ── Selected place and its dossier ────────────────────────────────────────
  protected readonly selectedId = linkedSignal<string | null>(() => {
    const entity = this.geography.entity(this.place());
    return entity && this.boundaryLevels().includes(entity.level) ? entity.id : null;
  });
  private readonly selectedEntity = computed(() => this.geography.entity(this.selectedId()));

  /** Place to move the camera to as soon as its boundary is available. */
  private readonly pendingFit = signal<string | null>(null);

  /** Datasets published at the selected place's level: everything that can describe it. */
  private readonly profileDatasets = computed<readonly DatasetInfo[]>(() => {
    const level = this.selectedEntity()?.level;
    return level ? this.catalog.datasets().filter((d) => d.geoLevels.includes(level)) : [];
  });

  /** Loads every dataset once a place is selected; a dataset that fails is reported, not dropped silently. */
  protected readonly profileIndexes = rxResource({
    params: () => (this.selectedId() ? this.profileDatasets().map((d) => d.id) : undefined),
    stream: ({ params }) =>
      forkJoin(
        params.map((id) =>
          this.observations.index(id).pipe(
            map((index): readonly [string, ObservationIndex | null] => [id, index]),
            catchError(() => of([id, null] as const)),
          ),
        ),
      ),
  });

  protected readonly dossierPlace = computed<DossierPlace | null>(() => {
    const entity = this.selectedEntity();
    if (!entity) {
      return null;
    }
    const parent =
      entity.level === this.fineLevel() ? this.geography.entity(entity.parentId) : undefined;
    return {
      id: entity.id,
      name: entity.name,
      level: entity.level,
      levelLabel: this.levelName(entity.level),
      facts: this.placeFacts(entity, parent),
      countryName: this.countryName(),
      parent: parent ? { id: parent.id, name: parent.name } : undefined,
    };
  });

  protected readonly dossierGroups = computed<DossierGroup[]>(() => {
    const entity = this.selectedEntity();
    const loaded = valueOf(this.profileIndexes) ?? [];
    if (!entity) {
      return [];
    }
    const indexes = new Map<string, ObservationIndex>();
    for (const [id, index] of loaded) {
      if (index) {
        indexes.set(id, index);
      }
    }
    const option = this.option();
    const period = this.selectedPeriod();
    return placeProfile({
      placeId: entity.id,
      peerIds: new Set(this.geography.atLevel(entity.level).map((e) => e.id)),
      countryId: this.geography.countryCode,
      datasets: this.profileDatasets(),
      indexes,
      preferredPeriod: (datasetId, indicatorId) =>
        option?.dataset.id === datasetId && option.indicator.id === indicatorId
          ? period
          : undefined,
    }).map((group) => ({ ...group, sources: this.catalog.sources(group.dataset.sourceIds) }));
  });

  protected readonly failedDatasets = computed(() => {
    const loaded = valueOf(this.profileIndexes) ?? [];
    const failedIds = new Set(loaded.filter(([, index]) => !index).map(([id]) => id));
    if (this.profileIndexes.error()) {
      return ['The datasets'];
    }
    return this.profileDatasets()
      .filter((d) => failedIds.has(d.id))
      .map((d) => d.title);
  });

  /** All data needed before the URL may be rewritten, so a deep link is not cut short while loading. */
  private readonly ready = computed(() => {
    if (!this.catalog.catalog() || this.geography.entities().length === 0) {
      return false;
    }
    const option = this.option();
    return !option || valueOf(this.index)?.datasetId === option.dataset.id || !!this.index.error();
  });

  constructor() {
    // Fetch the fine boundaries once they are drawn or a place at that level is selected (latched).
    effect(() => {
      const fine = this.fineLevel();
      if (
        fine &&
        (this.detailed() ||
          this.wantedFillLevel() === fine ||
          this.selectedEntity()?.level === fine)
      ) {
        this.fineWanted.set(true);
      }
    });

    // Fit the camera to a place chosen from the search or the dossier once its polygon is loaded.
    effect(() => {
      const id = this.pendingFit();
      const map = this.map();
      if (!id || !map) {
        return;
      }
      const feature =
        valueOf(this.coarseBoundaries)?.features.find((f) => f.id === id) ??
        this.fineCollection()?.features.find((f) => f.id === id);
      const bounds = feature ? featureBounds(feature) : null;
      if (bounds && map.fitBox(bounds, this.fitPadding())) {
        this.pendingFit.set(null);
      }
    });

    effect(() => {
      if (!this.ready()) {
        return;
      }
      const view = this.currentView();
      const params: Params = {
        layer: this.layerKey() ?? NO_LAYER,
        period: this.layerKey() ? (this.selectedPeriod() ?? null) : null,
        place: this.selectedId(),
        basemap: this.basemapId() === (this.basemaps[0]?.id ?? null) ? null : this.basemapId(),
        borders: this.showBorders() ? null : '0',
        opacity: this.fillOpacity() === DEFAULT_OPACITY ? null : String(this.fillOpacity()),
        view: view ? formatView(view) : (this.view() ?? null),
      };
      untracked(() => this.writeUrl(params));
    });
  }

  protected setLayer(key: string): void {
    this.layerKey.set(key === NO_LAYER ? null : key);
  }

  protected selectPlace(id: string): void {
    this.selectedId.update((current) => (current === id ? null : id));
  }

  /** Selects a place (from the search or the dossier) and moves the camera to it. */
  protected goToPlace(id: string): void {
    this.selectedId.set(id);
    this.pendingFit.set(id);
  }

  protected onSearchSelected(id: string, input: HTMLInputElement): void {
    input.value = '';
    this.query.set('');
    input.blur();
    this.goToPlace(id);
  }

  protected zoomToSelected(): void {
    this.pendingFit.set(this.selectedId());
  }

  protected mapIndicator(key: string): void {
    this.layerKey.set(key);
  }

  protected onViewChanged(view: MapView): void {
    this.currentView.set(view);
  }

  /** Level name inside a sentence. */
  protected levelNoun(level: GeoLevel | null | undefined): string {
    return lowerFirst(this.levelName(level));
  }

  protected levelName(level: GeoLevel | null | undefined): string {
    return this.catalog.country()?.levels.find((l) => l.id === level)?.name ?? 'Area';
  }

  private otherLevel(level: GeoLevel | null): GeoLevel | null {
    return level === this.coarseLevel() ? this.fineLevel() : this.coarseLevel();
  }

  private attributionFor(level: GeoLevel | null): string {
    return (level && this.catalog.boundarySource(level)?.attribution) || '';
  }

  private fitPadding(): FitPadding | number {
    if (this.narrow) {
      return 24;
    }
    // Keep the place clear of the floating panels (layer panel on the left, dossier on the right).
    return { top: 40, bottom: 40, left: this.panelOpen() ? 340 : 40, right: 420 };
  }

  private placeFacts(entity: GeoEntity, parent: GeoEntity | undefined): string[] {
    const facts: string[] = [];
    if (parent) {
      const kind = entity.kind ? entity.kind[0].toUpperCase() + entity.kind.slice(1) : null;
      const area = entity.urban === undefined ? null : entity.urban ? 'urban' : 'rural';
      facts.push(
        [kind, area, `${this.levelName(parent.level)} ${parent.name}`].filter(Boolean).join(' · '),
      );
    }
    const children = this.geography.children(entity.id);
    if (children.length > 0) {
      const byKind = new Map<string, number>();
      for (const child of children) {
        const kind = child.kind ?? 'other';
        byKind.set(kind, (byKind.get(kind) ?? 0) + 1);
      }
      const kinds = [...byKind.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([kind, n]) => `${n} ${kind}`)
        .join(', ');
      facts.push(`${children.length} × ${this.levelName(children[0].level)}: ${kinds}`);
    }
    return facts;
  }

  private writeUrl(params: Params): void {
    const current = this.route.snapshot.queryParamMap;
    const changed = Object.entries(params).some(
      ([key, value]) => (current.get(key) ?? null) !== (value ?? null),
    );
    if (changed) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: params,
        replaceUrl: true,
      });
    }
  }
}
