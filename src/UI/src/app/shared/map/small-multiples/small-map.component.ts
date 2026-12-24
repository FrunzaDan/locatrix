import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnDestroy,
  output,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ContentStore } from '../../../core/stores/content-store.service';
import { MAP_INK, NO_DATA, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { BoundaryFeature } from '../../../interfaces/geography';
import { ColorScale } from '../../colour/color-scale';
import { AppLink } from '../../url/app-links';
import {
  cachedLayout,
  circleOn,
  rovingIndex,
  SmallMapCircle,
  SmallMapShape,
  tooltipAnchor,
} from './small-map';
import { PointedPlace } from '../../pointed-place/pointed-place.service';

/**
 * A small map drawn as SVG (UX wave 3, ADR-0079): every feature of a boundary file filled with the colour `scale`
 * gives its value, grey where there is none (a coverage gap of the scale: grey too, said in the tooltip). Generic: it
 * knows nothing of categories or places' levels, so a page can lay out several (a category's key values, a county's
 * municipalities).
 *
 * Pointer: hovering a feature shows a tooltip (name and value); a click opens `linkOf(id)` when given and emits `pick`.
 * Keyboard and screen readers: a visually hidden list of the features (by name) with their values, one tab stop with
 * arrow keys, Home and End between them (as the place tab bar); the focused one is outlined on the map with its
 * tooltip, and Enter opens its link. The drawing itself is `aria-hidden`.
 */
@Component({
  selector: 'lx-small-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  templateUrl: './small-map.component.html',
  styleUrl: './small-map.component.scss',
})
export class SmallMapComponent implements OnDestroy {
  /** The boundary features (each with `id` and `name`); the same array for several maps is projected once. */
  readonly features = input.required<readonly BoundaryFeature[]>();
  /** The value of each feature id; a feature without one is drawn as no data. */
  readonly values = input<ReadonlyMap<string, number>>(new Map());
  /** The colours; null: every feature is drawn in the no-data grey (outlines only). */
  readonly scale = input<ColorScale | null>(null);
  /** How a value is written in the tooltip and the list. */
  readonly format = input<(value: number) => string>((v) => String(v));
  /** The accessible name of the map's list of features ("Counties by unemployment rate"). */
  readonly label = input.required<string>();
  /** Where a feature leads (a place's page); null: features are not links (the list then only reads them). */
  readonly linkOf = input<((id: string) => AppLink) | null>(null);
  /** A feature drawn picked out (wave 4: the county whose municipalities are shown); null: none. */
  readonly selected = input<string | null>(null);
  /** A circle drawn over the map with its centre (a search around a place); null: none. */
  readonly circle = input<SmallMapCircle | null>(null);
  /** A click on a feature (also when it is a link). */
  readonly pick = output<string>();

  private readonly theme = inject(COLOR_THEME);
  private readonly content = inject(ContentStore);
  private readonly router = inject(Router);

  protected readonly layout = computed(() => cachedLayout(this.features()));
  protected readonly viewBox = computed(() => `0 0 ${this.layout().width} ${this.layout().height}`);
  private readonly byId = computed(
    () => new Map(this.layout().shapes.map((s) => [s.id, s] as const)),
  );
  /** The features by name, as the list reads them. */
  protected readonly ordered = computed(() => {
    const byName = this.content.byName();
    return [...this.layout().shapes].sort((a, b) => byName(a.name, b.name));
  });

  /** Each feature's fill in the current theme. */
  protected readonly fills = computed(() => {
    const scale = this.scale();
    const values = this.values();
    const theme = this.theme();
    const gaps = scale?.gap?.ids;
    const none = themedColor(scale?.noDataColor ?? NO_DATA, theme);
    return new Map(
      this.layout().shapes.map((s) => {
        const value = values.get(s.id);
        const color =
          !scale || value === undefined || gaps?.has(s.id)
            ? none
            : themedColor(scale.colorFor(value), theme);
        return [s.id, color] as const;
      }),
    );
  });
  protected readonly separator = computed(() => themedColor(MAP_INK.separator, this.theme()));

  /** The feature under the pointer or focused in the list. */
  private readonly own = signal<string | null>(null);
  private readonly pointed = inject(PointedPlace, { optional: true });
  /** The feature picked out with its value: the one pointed at here, else the one another view points at (ADR-0123). */
  protected readonly active = computed(() => this.own() ?? this.pointed?.elsewhere(this) ?? null);
  protected readonly activeShape = computed(() => this.shapeOf(this.active()));
  protected readonly selectedShape = computed(() => this.shapeOf(this.selected()));
  protected readonly ring = computed(() => {
    const circle = this.circle();
    return circle ? circleOn(this.layout(), circle) : null;
  });
  protected readonly tipAt = computed(() => {
    const shape = this.activeShape();
    return shape ? tooltipAnchor(shape, this.layout()) : null;
  });
  /** The list entry in the tab order (roving focus). */
  protected readonly focusIndex = signal(0);

  /** A feature's value in words: the formatted value, the coverage gap's label, or "No data". */
  protected valueText(id: string): string {
    const gap = this.scale()?.gap;
    if (gap?.ids.has(id)) {
      return gap.label;
    }
    const value = this.values().get(id);
    return value === undefined
      ? $localize`:Tooltip and list entry of a small map for a place without a value@@categoryPage.smallMap.noData:No data`
      : this.format()(value);
  }

  protected link(id: string): AppLink | null {
    return this.linkOf()?.(id) ?? null;
  }

  protected open(id: string): void {
    this.pick.emit(id);
    const link = this.link(id);
    if (link) {
      void this.router.navigate(link.commands, {
        queryParams: link.queryParams,
        fragment: link.fragment,
      });
    }
  }

  protected enter(id: string): void {
    this.own.set(id);
    this.pointed?.point(this, id);
  }

  protected leave(id: string): void {
    if (this.own() === id) {
      this.own.set(null);
      this.pointed?.point(this, null);
    }
  }

  protected focused(id: string, index: number): void {
    this.enter(id);
    this.focusIndex.set(index);
  }

  /** Arrows, Home and End move the focus along the list (one tab stop for the whole map). */
  protected onKey(event: KeyboardEvent): void {
    const list = (event.target as HTMLElement).closest('ul');
    const items = [...(list?.querySelectorAll<HTMLElement>('[data-feature]') ?? [])];
    const at = items.indexOf(event.target as HTMLElement);
    const to = at < 0 ? null : rovingIndex(event.key, at, items.length);
    if (to === null) {
      return;
    }
    event.preventDefault();
    items[to]?.focus();
  }

  ngOnDestroy(): void {
    this.pointed?.point(this, null);
  }

  private shapeOf(id: string | null): SmallMapShape | null {
    return id ? (this.byId().get(id) ?? null) : null;
  }
}
