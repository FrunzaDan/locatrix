import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatNumber, formatPeriod, formatValue } from '../../../../core/i18n/format';
import { lowerFirst } from '../../../../core/i18n/text';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { COLOR_THEME } from '../../../../core/theme/theme.service';
import { categoricalColor } from '../../../../core/theme/palette';
import { GeoEntity } from '../../../../interfaces/geography';
import {
  BEYOND_ZONE,
  BREAK_GAP,
  percentileWords,
  positionOf,
} from '../../../../shared/analytics/distribution';
import { upperFirst } from '../../../../shared/analytics/coverage-gaps';
import { indicatorReference } from '../../../../shared/colour/color-scale';
import { isRanked, rankDirection } from '../../../../shared/indicators/indicator-traits';
import { PlacePreviewDirective } from '../../../../shared/place-preview/place-preview.directive';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { AppLink, placeLink } from '../../../../shared/url/app-links';
import { MorphLinkDirective } from '../../../../shared/ui/view-transition/view-transition.directives';
import { RowView } from '../../place-dataset.component';
import {
  Dot,
  drawOrder,
  groupOf,
  labelAnchor,
  labelSide,
  nearestDot,
  nearestPlaces,
  reachFor,
  sizesFor,
  stripOf,
  swarm,
} from './place-distribution';
import { PlaceNames } from '../../../../shared/geography/place-names';
import { PointedPlace } from '../../../../shared/pointed-place/pointed-place.service';
import { PointsAtDirective } from '../../../../shared/pointed-place/points-at.directive';

/** Fewest places worth a strip. */
const MIN_PLACES = 3;
/** Pixels kept free at both ends of the strip, and above (labels) and below (the end values). */
const PAD = 12;
const TOP = 26;
const BOTTOM = 22;
/** Rough width of a character of the 12 px labels. */
const CHAR = 6.4;
/** How many places each way the keyboard list names. */
const NEAR = 3;

interface Drawing {
  readonly dots: readonly Dot[];
  readonly radius: number;
  readonly pad: number;
  readonly axisY: number;
  readonly half: number;
  readonly height: number;
  readonly breaks: readonly number[];
  readonly reference: {
    readonly x: number;
    readonly text: string;
    readonly anchor: 'start' | 'middle' | 'end';
  } | null;
  readonly me: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly labelY: number;
    readonly text: string;
    readonly anchor: 'start' | 'middle' | 'end';
  } | null;
  readonly minText: string;
  readonly maxText: string;
}

interface Tip {
  readonly id: string;
  readonly name: string;
  readonly value: string;
  readonly left: number;
  readonly top: number;
  /** The dot itself, for its ring. */
  readonly dot: { readonly x: number; readonly y: number; readonly radius: number };
  readonly pinned: boolean;
  readonly link: AppLink;
}

/**
 * "Among all places" on the Overview (UX wave 6, ADR-0080): every place of the level as a dot on the value the map
 * shows (a beeswarm, one `<circle>` per place), the place ringed in the brand colour with its name, its parent's
 * places in a second colour, the reference line labelled as on the maps. The drawing is for the eye (`aria-hidden`):
 * the keyboard and screen readers get the place's position in words and the places just above and below, linked.
 * Dots are grey, not the map's rating colours: the map above already says better or worse, and the strip's colours
 * are kept for "this place" and "its parent's places".
 */
@Component({
  selector: 'lx-place-distribution',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PointsAtDirective,
    IconComponent,
    MorphLinkDirective,
    PlacePreviewDirective,
    RouterLink,
    SourceChipComponent,
  ],
  templateUrl: './place-distribution.component.html',
  styleUrl: './place-distribution.component.scss',
})
export class PlaceDistributionComponent {
  readonly place = input.required<GeoEntity>();
  /** Every place of the level on the map's value and period (the map's `valuesShown`). */
  readonly values = input.required<ReadonlyMap<string, number>>();
  /** Places drawn but given no position (coverage gaps, small groups; ADR-0103). */
  readonly unranked = input<ReadonlySet<string>>();
  /** The place's row of the value shown: its indicator, unit and sources. */
  readonly view = input.required<RowView>();
  /** The map's period as published ("2023"); empty when not known. */
  readonly period = input('');
  readonly parent = input<{ readonly id: string; readonly name: string } | null>(null);

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly router = inject(Router);
  private readonly theme = inject(COLOR_THEME);
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('strip');

  protected readonly width = signal(720);
  private readonly own = signal<{ id: string; pinned: boolean } | null>(null);
  private readonly pointed = inject(PointedPlace, { optional: true });
  /** The dot named: the one pointed at here, else the one another view points at (ADR-0123). */
  private readonly hover = computed(() => {
    const id = this.pointed?.elsewhere(this);
    return this.own() ?? (id ? { id, pinned: false } : null);
  });
  private pointerType = 'mouse';

  protected readonly sources = computed(() =>
    this.catalog.sources(this.view().row.dataset.sourceIds),
  );
  protected readonly parentColour = computed(() => categoricalColor(1, this.theme()));

  /** Ranked values only (the map never ranks sensitive or categorical ones; asserted here as well). */
  protected readonly shown = computed(
    () => isRanked(this.view().row.indicator) && this.values().size >= MIN_PLACES,
  );
  protected readonly inPeriod = computed(() => {
    const period = formatPeriod(this.period());
    return $localize`:Beside the heading of the strip of every place; period is the map's period, e.g. 2023@@placeDistribution.inPeriod:in ${period}:period:`;
  });
  protected readonly hint = computed(() => {
    const places = this.catalog.levelCount(this.place().level, this.values().size);
    return $localize`:After the indicator's name above the strip of every place; PLACES is how many places have a dot, a counted level in words, e.g. 42 counties@@placeDistribution.hint: — one dot for each of ${places}:places:, on the value the map shows.`;
  });

  private format(value: number): string {
    const indicator = this.view().row.indicator;
    return formatValue(value, indicator.unit, indicator.decimals);
  }

  private nameOf(id: string): string {
    return this.placeNames.name(id);
  }

  /** The reference as Explore's scale takes it: the country's value of a rate, else the average of the places. */
  private readonly reference = computed(() => {
    const view = this.view();
    const period = this.period();
    // The country's value is the place file's latest one: used only when the map shows that period.
    const national =
      view.latest && view.latest.period === period
        ? (view.latest.countryValue ?? undefined)
        : undefined;
    return indicatorReference(
      [...this.values().values()],
      view.row.indicator,
      { value: national, label: this.geography.country()?.name ?? '' },
      period,
    );
  });

  private readonly layout = computed(() => {
    if (!this.shown()) {
      return null;
    }
    const values = this.values();
    const place = this.place().id;
    const parentId = this.parent()?.id ?? null;
    const parentOf = (id: string) => this.geography.entity(id)?.parentId;
    const reference = this.reference();
    const strip = stripOf(values, reference?.value, MIN_PLACES);
    if (!strip) {
      return null;
    }
    const sizes = sizesFor(this.width());
    const inner = this.width() - 2 * PAD;
    const entries = [...values].map(([id, value]) => ({
      id,
      value,
      group: groupOf(id, place, parentOf, parentId),
    }));
    return { strip, reference, inner, swarm: swarm(entries, strip, inner, sizes) };
  });

  /** Everything the SVG draws, in pixels. */
  protected readonly drawing = computed<Drawing | null>(() => {
    const layout = this.layout();
    if (!layout) {
      return null;
    }
    const { strip, swarm: sw, inner, reference } = layout;
    const width = this.width();
    const half = Math.max(sw.half, 10);
    const axisY = TOP + half;
    const height = axisY + half + BOTTOM;
    const dots = drawOrder(sw.dots);
    const textX = (x: number, text: string) => labelAnchor(x, width, text.length * CHAR);
    const breaks: number[] = [];
    if (strip.below > 0) {
      breaks.push(PAD + (BEYOND_ZONE + BREAK_GAP / 2) * inner);
    }
    if (strip.above > 0) {
      breaks.push(PAD + (1 - BEYOND_ZONE - BREAK_GAP / 2) * inner);
    }
    const ref = reference
      ? (() => {
          const x = PAD + strip.x(reference.value) * inner;
          const text = `${upperFirst(reference.heading ?? reference.label)} ${this.format(reference.value)}`;
          return { x, text, anchor: textX(x, text) };
        })()
      : null;
    const own = sw.dots.find((d) => d.group === 'place');
    let me: Drawing['me'] = null;
    if (own) {
      const x = PAD + own.x;
      const y = axisY + own.y;
      const text = this.place().name;
      const radius = sw.radius + 4;
      const above = labelSide(own.y, radius, half, 14) === 'above';
      me = {
        x,
        y,
        radius,
        labelY: above ? y - radius - 4 : y + radius + 12,
        text,
        anchor: textX(x, text),
      };
    }
    return {
      dots,
      radius: sw.radius,
      pad: PAD,
      axisY,
      half,
      height,
      breaks,
      reference: ref,
      me,
      minText: this.format(strip.min),
      maxText: this.format(strip.max),
    };
  });

  /** Dots ascending by x, for finding the one under a pointer. */
  private readonly byX = computed(() =>
    [...(this.layout()?.swarm.dots ?? [])].sort((a, b) => a.x - b.x),
  );

  /** Said under the strip when far-out values are squeezed at the ends. */
  protected readonly squeezed = computed(() => {
    const strip = this.layout()?.strip;
    if (!strip || (strip.below === 0 && strip.above === 0)) {
      return null;
    }
    const below = formatNumber(strip.below);
    const above = formatNumber(strip.above);
    return $localize`:Under the strip of every place when far-out values are squeezed at its ends; below and above are counts of places@@placeDistribution.squeezed:Values far from the rest are squeezed at the ends of the strip (below: ${below}:below:, above: ${above}:above:).`;
  });

  /** Said when so many places share a value that dots must overlap even at the smallest size. */
  protected readonly crowdedNote = computed(() =>
    this.layout()?.swarm.crowded
      ? $localize`:Under the strip of every place when many places have nearly the same value, so dots overlap@@placeDistribution.crowded:Where many places have nearly the same value, dots overlap.`
      : null,
  );

  protected readonly position = computed(() => {
    if (!this.shown()) {
      return null;
    }
    const indicator = this.view().row.indicator;
    const position = positionOf(
      this.values(),
      this.place().id,
      rankDirection(indicator),
      this.unranked(),
    );
    return percentileWords(
      position,
      rankDirection(indicator),
      lowerFirst(this.catalog.levelPlural(this.place().level)),
    );
  });

  protected readonly near = computed(() => {
    if (!this.shown()) {
      return null;
    }
    const nearest = nearestPlaces(this.values(), this.place().id, NEAR);
    if (nearest.above.length === 0 && nearest.below.length === 0) {
      return null;
    }
    const name = (n: { id: string; value: number }) => ({
      id: n.id,
      name: this.nameOf(n.id),
      value: this.format(n.value),
      link: this.linkOf(n.id),
    });
    return { above: nearest.above.map(name), below: nearest.below.map(name) };
  });

  protected readonly tip = computed<Tip | null>(() => {
    const hover = this.hover();
    const drawing = this.drawing();
    const dot = hover ? this.byX().find((d) => d.id === hover.id) : undefined;
    if (!hover || !drawing || !dot) {
      return null;
    }
    const width = this.width();
    return {
      id: dot.id,
      name: this.nameOf(dot.id),
      value: this.format(dot.value),
      left: Math.min(Math.max(PAD + dot.x, 70), width - 70),
      top: drawing.axisY + dot.y - drawing.radius - 4,
      dot: { x: PAD + dot.x, y: drawing.axisY + dot.y, radius: drawing.radius + 2.5 },
      pinned: hover.pinned,
      link: this.linkOf(dot.id),
    };
  });

  constructor() {
    // The strip draws at the width it has (1 px = 1 unit), so a phone gets a shorter, wider-spaced strip.
    const destroy = inject(DestroyRef);
    effect((onCleanup) => {
      const element = this.frame()?.nativeElement;
      if (!element || typeof ResizeObserver === 'undefined') {
        return;
      }
      const measure = () => {
        const w = Math.round(element.getBoundingClientRect().width);
        if (w >= 200) {
          this.width.set(Math.min(w, 1400));
        }
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    });
    destroy.onDestroy(() => this.setOwn(null));
  }

  /** Another place's page, at the value the strip draws. */
  private linkOf(id: string): AppLink {
    const { dataset, indicator } = this.view().row;
    return placeLink(id, { datasetId: dataset.id, indicatorId: indicator.id });
  }

  /** The dot under a pointer event, by its position in the strip's own units. */
  private dotAt(event: PointerEvent | MouseEvent): Dot | null {
    const svg = this.svg()?.nativeElement;
    const drawing = this.drawing();
    if (!svg || !drawing) {
      return null;
    }
    const box = svg.getBoundingClientRect();
    const scale = box.width > 0 ? this.width() / box.width : 1;
    const x = (event.clientX - box.left) * scale - drawing.pad;
    const y = (event.clientY - box.top) * scale - drawing.axisY;
    return nearestDot(this.byX(), x, y, reachFor(this.pointerType));
  }

  private setOwn(hover: { id: string; pinned: boolean } | null): void {
    this.own.set(hover);
    this.pointed?.point(this, hover?.id ?? null);
  }

  protected onDown(event: PointerEvent): void {
    this.pointerType = event.pointerType || 'mouse';
  }

  protected onMove(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      return;
    }
    this.pointerType = event.pointerType || 'mouse';
    const dot = this.dotAt(event);
    this.setOwn(dot ? { id: dot.id, pinned: false } : null);
  }

  protected onLeave(): void {
    if (!this.own()?.pinned) {
      this.setOwn(null);
    }
  }

  protected onClick(event: MouseEvent): void {
    const dot = this.dotAt(event);
    if (!dot) {
      this.setOwn(null);
      return;
    }
    // A finger first names the place (a link then offers the page); a pointer opens it at once.
    if (this.pointerType === 'touch' && this.own()?.id !== dot.id) {
      this.setOwn({ id: dot.id, pinned: true });
      return;
    }
    if (dot.id !== this.place().id) {
      const { commands, fragment } = this.linkOf(dot.id);
      void this.router.navigate(commands, { fragment });
    }
  }
}
