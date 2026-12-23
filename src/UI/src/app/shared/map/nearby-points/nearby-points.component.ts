import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { OverlayCollection, SourceInfo } from '../../../interfaces/catalog';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import {
  Box,
  DEFAULT_NEARBY_KM,
  isListable,
  NEARBY_RADII_KM,
  NearbyLayerInput,
  NearbyPoint,
  pointsNear,
  shownCount,
} from '../nearby';
import { PointsAtDirective } from '../map-pointing';
import { drawnTest, hiddenKinds } from '../overlay-kinds';
import { yearFilter } from '../overlay-time';
import { SourceAttributionComponent } from '../../ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../ui/source-chip/source-chip.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { IconName } from '../../../core/config/icons.constants';
import {
  FeatureIcons,
  featureIcon,
  overlayFeatureIcons,
  overlayIcon,
} from '../../indicators/thing-icons';
import { MapFeatureRef } from '../choropleth-map/map-types';

/** A point with its own icon in a layer of several kinds of things (bus stops and stations); null in any other. */
interface ListedPoint extends NearbyPoint {
  readonly icon: IconName | null;
}

/** One layer's block: its points within the radius, or why it has none listed. */
interface LayerView {
  readonly id: string;
  readonly title: string;
  /** What the layer's points are, next to its title. */
  readonly icon: IconName;
  readonly sources: readonly SourceInfo[];
  readonly state: 'loading' | 'failed' | 'ready';
  readonly points: readonly ListedPoint[];
  readonly total: number;
  readonly hidden: number;
  readonly unplaced: number;
  /** Kinds switched off in the layer's legend are left out: said under its count. */
  readonly partial: boolean;
}

function withIcons(
  points: readonly NearbyPoint[],
  file: OverlayCollection,
  icons: FeatureIcons | null,
): readonly ListedPoint[] {
  if (icons === null || typeof icons === 'string') {
    return points.map((p) => ({ ...p, icon: null }));
  }
  const ids = new Set(points.map((p) => p.id));
  const byId = new Map(
    file.features
      .filter((f) => ids.has(f.properties.id))
      .map((f) => [f.properties.id, featureIcon(icons, f.properties)]),
  );
  return points.map((p) => ({ ...p, icon: byId.get(p.id) ?? null }));
}

/**
 * "Points nearby" (wave 17, owner question 7): the points of the listed overlays within 5, 10 or 25 km of a place's
 * bounding box, nearest first, by straight-line distance (said so in the text, never "by road"). Each layer names its
 * sources and licence. Nothing is downloaded here: the page passes files it already has. No position words ("closest",
 * a rank): the order is distance only, so sensitive layers read the same as the others. Tiled point layers are named
 * as not listed (their points live in map tiles).
 */
@Component({
  selector: 'lx-nearby-points',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatButtonToggleModule,
    IconComponent,
    PointsAtDirective,
    SourceAttributionComponent,
    SourceChipComponent,
  ],
  templateUrl: './nearby-points.component.html',
  styleUrl: './nearby-points.component.scss',
})
export class NearbyPointsComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** The selected place's [west, south, east, north]; null while unknown. */
  readonly box = input<Box | null>(null);
  readonly layers = input<readonly NearbyLayerInput[]>([]);
  /** Shows the "Points nearby" heading (the dossier); a page that has its own heading turns it off. */
  readonly heading = input(true);
  /** The level of each layer's title: below the component's heading (4 in the dossier, 3 on a page). */
  readonly layerLevel = input(4);
  /** Measured from a place's bounding box (the dossier) or from one point (a selected feature's card). */
  readonly from = input<'place' | 'point'>('place');
  /** A feature left out of its own layer's list (the selected one, when measuring from its point). */
  readonly exclude = input<MapFeatureRef | null>(null);
  /** The points can be chosen: each is a button that emits its feature (God's Eye opens its card). */
  readonly selectable = input(false);
  readonly pointSelected = output<MapFeatureRef>();

  protected readonly radii = NEARBY_RADII_KM;
  protected readonly radius = signal(DEFAULT_NEARBY_KM);
  /** Layer id → how many times "Show more" was pressed; reset for another place or radius. */
  private readonly mores = linkedSignal<unknown, ReadonlyMap<string, number>>({
    source: () => [this.box(), this.radius()],
    computation: () => new Map(),
  });

  private readonly active = computed(() =>
    this.layers().filter((l) => l.active && l.info.geometry === 'point'),
  );
  /** Active point layers drawn from tiles: named, not listed. */
  protected readonly tiled = computed(() =>
    this.active()
      .filter((l) => !isListable(l.info))
      .map((l) => l.info.title),
  );

  protected readonly views = computed<LayerView[]>(() => {
    const box = this.box();
    if (!box) {
      return [];
    }
    const km = this.radius();
    const mores = this.mores();
    return this.active()
      .filter((l) => isListable(l.info))
      .map((l) => {
        const base = {
          id: l.info.id,
          title: l.year ? `${l.info.title} · ${l.year}` : l.info.title,
          icon: overlayIcon(l.info),
          sources: this.catalog.sources(l.info.sourceIds),
          partial: !!l.hidden?.length,
        };
        if (typeof l.state !== 'object') {
          const state = l.state === 'failed' ? 'failed' : 'loading';
          return { ...base, state, points: [], total: 0, hidden: 0, unplaced: 0 };
        }
        const exclude = this.exclude();
        const near = pointsNear(
          l.info,
          l.state,
          box,
          km,
          drawnTest(yearFilter(l.info, l.year), hiddenKinds(l.info, l.hidden)),
          exclude?.layerId === l.info.id ? exclude.featureId : undefined,
        );
        const shown = shownCount(near.points.length, mores.get(l.info.id) ?? 0);
        return {
          ...base,
          state: 'ready' as const,
          points: withIcons(near.points.slice(0, shown), l.state, overlayFeatureIcons(l.info)),
          total: near.points.length,
          hidden: near.points.length - shown,
          unplaced: near.unplaced,
        };
      });
  });

  protected readonly visible = computed(() => this.views().length > 0 || this.tiled().length > 0);

  /** How far a point is within the radius chosen (0–1), for the small bar beside its distance. */
  protected reach(km: number): number {
    return Math.min(Math.max(km / this.radius(), 0), 1);
  }

  protected choose(layerId: string, featureId: string): void {
    this.pointSelected.emit({ layerId, featureId });
  }

  protected setRadius(km: number): void {
    this.radius.set(km);
  }

  /** Lists more points; once all are listed the button goes, and the focus moves to the layer's list, not the page. */
  protected showMore(id: string): void {
    this.mores.update((m) => new Map(m).set(id, (m.get(id) ?? 0) + 1));
    afterNextRender(
      () => {
        const layer = [
          ...this.host.nativeElement.querySelectorAll<HTMLElement>('[data-layer]'),
        ].find((el) => el.dataset['layer'] === id);
        if (layer && !layer.querySelector('button.more')) {
          layer.querySelector<HTMLElement>('ul')?.focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected kmLabel(km: number): string {
    const n = formatNumber(km);
    return $localize`:A radius choice in kilometres@@nearby.points.radius:${n}:km: km`;
  }

  protected readonly radiusGroupLabel = $localize`:Accessible name of the choice of radius around a place, measured in a straight line@@nearby.points.radiusGroup:Distance from the place (straight-line)`;

  /** "2.3 km straight-line" or "inside the place's bounding box". */
  protected distance(km: number): string {
    if (km === 0 && this.from() === 'point') {
      return $localize`:A point at the same position as the selected point@@nearbyFeature.points.samePosition:at the same position`;
    }
    if (km === 0) {
      return $localize`:A point inside the bounding box of the place@@nearby.points.inside:inside the place's bounding box`;
    }
    const n = formatNumber(km, 1);
    return $localize`:Straight-line distance of a point from the place's bounding box@@nearby.points.away:${n}:km: km straight-line`;
  }

  /** "3 points within 10 km (straight-line)" in the plural form of the language. */
  protected count(total: number): string {
    const n = formatNumber(total);
    const km = formatNumber(this.radius());
    switch (pluralCategory(total)) {
      case 'one':
        return $localize`:Points of a layer near a place, plural form "one"@@nearby.points.countOne:${n}:count: point within ${km}:km: km (straight-line)`;
      case 'few':
        return $localize`:Points of a layer near a place, plural form "few" (Romanian 0, 2–19; unused in English)@@nearby.points.countFew:${n}:count: points within ${km}:km: km (straight-line)`;
      default:
        return $localize`:Points of a layer near a place, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@nearby.points.countOther:${n}:count: points within ${km}:km: km (straight-line)`;
    }
  }

  protected none(): string {
    const km = formatNumber(this.radius());
    return $localize`:A layer has no point near the place@@nearby.points.none:No point within ${km}:km: km (straight-line).`;
  }

  protected more(hidden: number): string {
    const n = formatNumber(hidden);
    return $localize`:Button that lists more points of a layer; how many are not listed yet@@nearby.points.more:Show more (${n}:count: not listed yet)`;
  }

  protected unplacedText(unplaced: number): string {
    const n = formatNumber(unplaced);
    return $localize`:Features of a layer that have no point position, so no distance@@nearby.points.unplaced:${n}:count: without a position, so not measured.`;
  }

  protected readonly howPoint = $localize`:How the points near a selected point are measured and ordered@@nearbyFeature.points.how:Straight-line distance from the selected point, nearest first; not the distance by road.`;

  protected tiledText(titles: readonly string[]): string {
    const list = titles.join(', ');
    return $localize`:Point layers drawn from map tiles, whose points the app does not list@@nearby.points.tiled:Shown only on the map, not listed: ${list}:layers:.`;
  }

  protected layerLabel(title: string): string {
    return $localize`:Accessible name of one layer's points near a place@@nearby.points.layerLabel:Points nearby: ${title}:layer:`;
  }
}
