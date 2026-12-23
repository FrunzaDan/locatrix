import { inject, Injectable, untracked } from '@angular/core';
import { OverlayFeature } from '../../../../interfaces/catalog';
import { MAP_INK } from '../../../../core/theme/palette';
import { featureInView } from '../../../../shared/map/in-view';
import { pulseDiameter } from '../../../../shared/map/map-motion';
import { pointPosition } from '../../../../shared/map/nearby';
import { drawnTest, hiddenKinds } from '../../../../shared/map/overlay-kinds';
import { yearFilter } from '../../../../shared/map/overlay-time';
import { GodsEyeCamera } from '../../gods-eye-camera.service';
import { GodsEyeOverlays } from '../../gods-eye-overlays.service';
import { GodsEyeViewport } from '../../gods-eye-viewport.service';
import { OverlayEntry } from '../../overlay-entry';

/** At most this many rings at once: more would hide the map they point at. */
export const MAX_YEAR_PULSES = 40;

/**
 * Another year of an overlay by year, chosen or played: each of its features in view answers with one ring, as a new
 * live event does (decoration; the legend counts the year's features). Too many for {@link MAX_YEAR_PULSES}: the
 * largest of a layer sized by a value, none of any other, as there is no reason to pick some. A year drawn from tiles
 * has no features to point at.
 */
@Injectable()
export class GodsEyeYearPulse {
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly camera = inject(GodsEyeCamera);
  private readonly viewport = inject(GodsEyeViewport);
  /** Overlay id → the year last drawn; a layer just switched on has none, so it does not pulse. */
  private readonly drawnYears = new Map<string, string>();

  /** Run in an effect of the page. */
  pulseYears(): void {
    const entries = this.overlays.overlayEntries().filter((e) => e.active && e.year !== null);
    untracked(() => {
      const on = new Set(entries.map((e) => e.info.id));
      for (const id of [...this.drawnYears.keys()].filter((known) => !on.has(known))) {
        this.drawnYears.delete(id);
      }
      for (const entry of entries) {
        const before = this.drawnYears.get(entry.info.id);
        this.drawnYears.set(entry.info.id, entry.year!);
        if (before !== undefined && before !== entry.year) {
          this.pulse(entry);
        }
      }
    });
  }

  private pulse(entry: OverlayEntry): void {
    const map = this.camera.map();
    const view = this.viewport.box();
    if (!map || !view || typeof entry.state !== 'object') {
      return;
    }
    const { info, year, hidden } = entry;
    const drawn = drawnTest(yearFilter(info, year), hiddenKinds(info, hidden));
    const { sizeBy, sizeDomain } = info.style;
    const size = (f: OverlayFeature): number | null => {
      const value = sizeBy ? f.properties[sizeBy] : null;
      return typeof value === 'number' ? value : null;
    };
    const features = entry.state.features.filter(
      (f) => (!drawn || drawn(f)) && pointPosition(f) !== null && featureInView(f, view),
    );
    if (features.length > MAX_YEAR_PULSES) {
      if (!sizeBy) {
        return;
      }
      features.sort((a, b) => (size(b) ?? -Infinity) - (size(a) ?? -Infinity));
    }
    for (const feature of features.slice(0, MAX_YEAR_PULSES)) {
      const [lng, lat] = pointPosition(feature)!;
      map.pulse(
        lng,
        lat,
        MAP_INK.line,
        sizeBy && sizeDomain ? pulseDiameter(size(feature), sizeDomain) : undefined,
      );
    }
  }
}
