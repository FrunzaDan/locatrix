import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { APP_CONFIG, BasemapOption } from '../../core/config/app-config.constants';
import { BasemapService } from '../../shared/map/basemap.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { MAX_OPACITY, MIN_OPACITY, parseOpacity } from './map-url-state';

/**
 * The map's look on God's Eye: the basemap (`basemap=`, from `APP_CONFIG.basemaps`, ADR-0019; by default the one marked
 * `godsEyeDefault`) and the fill's opacity (`opacity=`, 10–100 %): a drag previews once per frame, and the link is
 * written on release.
 */
/** God's Eye's basemap when the link names none: the one marked `godsEyeDefault`, else the first; null when none. */
export function defaultBasemapId(basemaps: readonly BasemapOption[]): string | null {
  return (basemaps.find((b) => b.godsEyeDefault) ?? basemaps[0])?.id ?? null;
}

@Injectable()
export class GodsEyeBasemap {
  private readonly link = inject(GodsEyeLink);
  private readonly choice = inject(GodsEyeLayerChoice);
  readonly basemaps = inject(APP_CONFIG).basemaps;
  /** The basemap of a link that names none. */
  readonly defaultBasemapId = defaultBasemapId(this.basemaps);

  readonly fillOpacity = linkedSignal({
    source: () => ({ link: { opacity: this.link.query.opacity() }, deps: null }),
    computation: this.link.writes.follow(({ opacity }) => parseOpacity(opacity)),
  });
  readonly basemapId = linkedSignal({
    source: () => ({ link: { basemap: this.link.query.basemap() }, deps: null }),
    computation: this.link.writes.follow<{ basemap: string | undefined }, null, string | null>(
      ({ basemap: requested }) =>
        this.basemaps.some((b) => b.id === requested) ? (requested ?? null) : this.defaultBasemapId,
    ),
  });
  readonly basemapOption = computed(() => this.basemaps.find((b) => b.id === this.basemapId()));
  readonly basemapStyle = inject(BasemapService).styleOf(() => this.basemapOption());
  /** The slider's range (10–100 %). */
  readonly minOpacity = MIN_OPACITY;
  readonly maxOpacity = MAX_OPACITY;
  /**
   * The opacity while the slider is dragged: the map follows it once per frame (`previewOpacity`), and the link is
   * written once, when the thumb is let go (`fillOpacity`). Null when not dragging.
   */
  private readonly draggedOpacity = signal<number | null>(null);
  private opacityFrame: number | null = null;
  private pendingOpacity: number | null = null;
  readonly mapOpacity = computed(() =>
    this.choice.layerKey() ? (this.draggedOpacity() ?? this.fillOpacity()) : 0,
  );

  /** The slider moves: the map takes the value on the next frame (one paint per frame, however fast the drag). */
  previewOpacity(value: number): void {
    if (!Number.isFinite(value)) {
      return;
    }
    this.pendingOpacity = value;
    if (this.opacityFrame !== null) {
      return;
    }
    this.opacityFrame = requestAnimationFrame(() => {
      this.opacityFrame = null;
      this.draggedOpacity.set(this.pendingOpacity);
    });
  }

  /** The thumb is let go (or a key moved it): the value goes to the link. */
  commitOpacity(value: number): void {
    if (this.opacityFrame !== null) {
      cancelAnimationFrame(this.opacityFrame);
      this.opacityFrame = null;
    }
    this.fillOpacity.set(value);
    this.draggedOpacity.set(null);
  }
}
