import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  output,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { rankedValues } from '../../../shared/analytics/coverage-gaps';
import { isTiled } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { drawnTest, hiddenKinds, kindsShownText } from '../../../shared/map/overlay-kinds';
import { yearFilter } from '../../../shared/map/overlay-time';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { GodsEyeBoundaries } from '../gods-eye-boundaries.service';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeCredits } from '../gods-eye-credits.service';
import { overlayIcon } from '../../../shared/indicators/thing-icons';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { GodsEyeLiveLayers } from '../gods-eye-live-layers.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyeSelection } from '../gods-eye-selection.service';
import { GodsEyeValues } from '../gods-eye-values.service';
import { extremesInView, whyNotRanked } from '../view-summary/view-summary';
import { areaKm2, shapeBox } from './area-geometry';
import { km2Text, kmText } from './area-map';
import {
  addable,
  eventsInShape,
  featuresInShape,
  PlacesInArea,
  placesInShape,
  placesInShapeByBounds,
  PlaceValue,
  placeValues,
  totalOf,
} from './area-report';
import { GodsEyeArea } from './gods-eye-area.service';
import { PlaceNames } from '../../../shared/geography/place-names';

/** Places of a list shown before "Show more", and how many more each press adds. */
const FIRST = 10;
const MORE = 50;

/**
 * The report of the area drawn (wave C, ADR-0075), in the right column: its size; each active overlay's features inside
 * (a layer from map tiles is "not counted", never 0); the places of the level shown wholly and partly inside (by their
 * outlines, or "by bounds" for a level drawn from tiles) with the fill indicator's value for the period shown, the
 * highest and lowest, and a total over the places wholly inside only when the indicator adds up (a count or an amount,
 * never a rate or share); live events inside. Everything is computed in the browser from files already loaded, and
 * said so. Close hides the report and keeps the area (the tools' "Report" reopens it); Clear removes the area.
 */
@Component({
  selector: 'lx-gods-eye-area-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, MatIconButton, SourceChipComponent],
  templateUrl: './gods-eye-area-report.component.html',
  styleUrl: './gods-eye-area-report.component.scss',
})
export class GodsEyeAreaReportComponent {
  protected readonly area = inject(GodsEyeArea);
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly values = inject(GodsEyeValues);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly live = inject(GodsEyeLiveLayers);
  private readonly camera = inject(GodsEyeCamera);
  private readonly panels = inject(GodsEyePanels);
  private readonly selection = inject(GodsEyeSelection);
  protected readonly credits = inject(GodsEyeCredits);

  /** The report was closed by one of its buttons, which goes with it: focus needs another place. */
  readonly closed = output<void>();

  // ── The area ──
  /** "Circle, radius 12.4 km" or "Polygon, 5 corners". */
  protected readonly kindLine = computed(() => {
    const shape = this.area.shape();
    if (!shape) {
      return '';
    }
    return shape.kind === 'circle'
      ? $localize`:Area report of God's Eye, the circle drawn, e.g. "Circle, radius 12.4 km (straight line)"@@area.report.circle:Circle, radius ${kmText(shape.radiusKm)}:radius: (straight line)`
      : $localize`:Area report of God's Eye, the polygon drawn, e.g. "Polygon, 5 corners"@@area.report.polygon:Polygon, ${formatNumber(shape.ring.length)}:corners: corners`;
  });
  protected readonly size = computed(() => {
    const shape = this.area.shape();
    return shape ? km2Text(areaKm2(shape)) : '';
  });

  // ── Overlays ──
  protected readonly overlayRows = computed(() => {
    const shape = this.area.shape();
    if (!shape) {
      return [];
    }
    return this.overlays
      .overlayEntries()
      .filter((e) => e.active)
      .map((e) => {
        const state = e.state;
        const status: 'counted' | 'tiled' | 'failed' | 'loading' = e.fromTiles
          ? 'tiled'
          : state === 'failed'
            ? 'failed'
            : typeof state === 'object'
              ? 'counted'
              : 'loading';
        return {
          id: e.info.id,
          title: e.info.title,
          icon: overlayIcon(e.info),
          year: e.year,
          kindsShown: kindsShownText(e),
          points: e.info.geometry === 'point',
          status,
          count:
            typeof state === 'object'
              ? featuresInShape(
                  state,
                  shape,
                  drawnTest(yearFilter(e.info, e.year), hiddenKinds(e.info, e.hidden)),
                )
              : null,
          sources: this.catalog.sources(e.info.sourceIds),
        };
      });
  });

  // ── Places of the level shown ──
  /** The level shown is drawn from tiles: its places are judged by their boxes ("by bounds"). */
  protected readonly byBounds = computed(() => {
    const collection = this.boundaries.fillCollection();
    return !!collection && isTiled(collection);
  });
  private readonly places = computed<PlacesInArea | null>(() => {
    const shape = this.area.shape();
    const collection = this.boundaries.fillCollection();
    const level = this.boundaries.fillLevel();
    if (!shape || !collection || !level) {
      return null;
    }
    if (!isTiled(collection)) {
      return placesInShape(collection, shape);
    }
    const boxes = this.geography
      .atLevel(level)
      .map((p) => ({ id: p.id, box: this.boundaries.placeBounds(p.id) }));
    return placesInShapeByBounds(boxes, shape);
  });
  /** Every place's box is unknown yet (a level from tiles whose bounds file has not arrived). */
  protected readonly placesUnknown = computed(() => {
    const p = this.places();
    return !!p && p.inside.length + p.partly.length === 0 && p.unknown > 0;
  });
  protected readonly unknownCount = computed(() => this.places()?.unknown ?? 0);
  protected readonly levelPlural = computed(() =>
    this.catalog.levelPlural(this.boundaries.fillLevel()),
  );

  /** The fill indicator, if any, and its measured values (coverage gaps left out). */
  protected readonly option = computed(() => this.choice.option());
  private readonly measured = computed<ReadonlyMap<string, number>>(() =>
    this.option() && this.values.viewed() ? this.values.measured().measured : new Map(),
  );
  protected readonly indicatorLine = computed(() =>
    this.option() ? this.values.legendTitle() : null,
  );

  protected readonly inside = computed<PlaceValue[]>(() =>
    placeValues(this.places()?.inside ?? [], this.measured()),
  );
  protected readonly partly = computed<PlaceValue[]>(() =>
    placeValues(this.places()?.partly ?? [], this.measured()),
  );
  protected readonly insideMores = linkedSignal({ source: this.area.shape, computation: () => 0 });
  protected readonly partlyMores = linkedSignal({ source: this.area.shape, computation: () => 0 });
  protected readonly insideShown = computed(() =>
    this.inside().slice(0, FIRST + this.insideMores() * MORE),
  );
  protected readonly partlyShown = computed(() =>
    this.partly().slice(0, FIRST + this.partlyMores() * MORE),
  );

  protected readonly notRanked = computed(() => whyNotRanked(this.option()?.indicator));
  /** The highest and lowest values among the places wholly or partly inside (ranked indicators only). */
  protected readonly extremes = computed(() => {
    if (!this.option() || this.notRanked()) {
      return null;
    }
    const ids = [...(this.places()?.inside ?? []), ...(this.places()?.partly ?? [])];
    const x = extremesInView(
      rankedValues({ measured: this.measured(), small: this.values.measured().small }),
      ids,
    );
    return x.valued > 1 ? x : null;
  });

  /** A total over the places wholly inside, only when the indicator adds up. */
  protected readonly total = computed(() => {
    const option = this.option();
    if (!option || !addable(option.indicator, this.values.shownView().kind === 'published')) {
      return null;
    }
    const t = totalOf(this.places()?.inside ?? [], this.measured());
    return t ? { ...t, text: this.values.formatFn()(t.total) } : null;
  });
  protected readonly totalSource = computed(() => {
    const names = this.credits
      .layerSources()
      .map((s) => s.name)
      .join(', ');
    return $localize`:Area report of God's Eye, how its total is made; the source is the indicator's source names@@area.report.totalNote:Computed in the browser from ${names}:source:, places wholly inside.`;
  });

  // ── Live events ──
  protected readonly liveRows = computed(() => {
    const shape = this.area.shape();
    if (!shape) {
      return [];
    }
    return this.live.service.views().flatMap((v) =>
      v.events
        ? [
            {
              id: v.info.id,
              title: v.info.title,
              icon: v.adapter.icon,
              count: v.adapter.count(eventsInShape(v.events, shape)),
              sources: this.catalog.sources(v.info.sourceIds),
            },
          ]
        : [],
    );
  });

  constructor() {
    // A level drawn from tiles is judged by its places' boxes: ask for its bounds file while the report shows.
    effect(() => {
      if (this.byBounds()) {
        this.boundaries.fineBoundsWanted.set(true);
      }
    });
  }

  protected close(): void {
    this.area.closeReport();
    this.closed.emit();
  }

  protected clear(): void {
    this.area.clear();
    this.closed.emit();
  }

  protected placeName(id: string): string {
    return this.placeNames.name(id);
  }

  protected valueText(value: number | null): string {
    return value === null
      ? $localize`:Area report of God's Eye, a place without a value of the indicator@@area.report.noValue:no value`
      : this.values.formatFn()(value);
  }

  protected formatCount(n: number | null): string {
    return formatNumber(n);
  }

  protected goTo(id: string): void {
    this.selection.goToPlace(id);
  }

  /** Frames the area, clear of the panels. */
  protected zoomTo(): void {
    const shape = this.area.shape();
    if (shape) {
      this.camera.map()?.fitBox(shapeBox(shape), this.panels.fitPadding());
    }
  }
}
