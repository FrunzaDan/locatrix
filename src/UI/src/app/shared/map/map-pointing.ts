import { computed, DestroyRef, Directive, inject, Injectable, input, signal } from '@angular/core';
import { MapFeatureRef } from './choropleth-map/map-types';

function sameFeature(a: MapFeatureRef | null, b: MapFeatureRef | null): boolean {
  return a === b || (!!a && !!b && a.layerId === b.layerId && a.featureId === b.featureId);
}

/**
 * A feature pointed at, shared by a map and the lists beside it: a row pointed at gets a soft ring on the map, a point
 * under the mouse on the map marks its row. Provided by a page that has both; without it the rows do nothing.
 */
@Injectable()
export class MapPointing {
  /** Pointed at in a list: the map's `pointedFeature`. */
  readonly inList = signal<MapFeatureRef | null>(null, { equal: sameFeature });
  /** Under the mouse on the map: the map's `featurePointed`. */
  readonly onMap = signal<MapFeatureRef | null>(null, { equal: sameFeature });
}

/**
 * A list row that stands for a map feature: `[lxPointsAt]="{ layerId, featureId }"`. Mouse and keyboard focus point at
 * it; a tap does not (it would leave the ring behind). Class `lx-pointed` while the map points at it: marked where it
 * is, the list is never scrolled to it.
 */
@Directive({
  selector: '[lxPointsAt]',
  host: {
    '[class.lx-pointed]': 'pointed()',
    '(pointerenter)': 'onPointer($event)',
    '(pointerleave)': 'leave()',
    '(focusin)': 'onFocus($event)',
    '(focusout)': 'leave()',
  },
})
export class PointsAtDirective {
  private readonly pointing = inject(MapPointing, { optional: true });

  readonly feature = input.required<MapFeatureRef | null>({ alias: 'lxPointsAt' });
  /** The feature this row put on the map: the one to take away, also when the row has another by then. */
  private shown: MapFeatureRef | null = null;

  protected readonly pointed = computed(() => {
    const feature = this.feature();
    return feature !== null && sameFeature(this.pointing?.onMap() ?? null, feature);
  });

  constructor() {
    // A row removed under the mouse gets no "leave".
    inject(DestroyRef).onDestroy(() => this.leave());
  }

  protected onPointer(event: PointerEvent): void {
    if (event.pointerType !== 'touch') {
      this.show();
    }
  }

  protected onFocus(event: FocusEvent): void {
    // Only focus that shows (the keyboard's): a tap focuses a button too.
    if ((event.target as Element).matches(':focus-visible')) {
      this.show();
    }
  }

  protected leave(): void {
    if (this.shown && sameFeature(this.pointing?.inList() ?? null, this.shown)) {
      this.pointing?.inList.set(null);
    }
    this.shown = null;
  }

  private show(): void {
    this.shown = this.feature();
    this.pointing?.inList.set(this.shown);
  }
}
