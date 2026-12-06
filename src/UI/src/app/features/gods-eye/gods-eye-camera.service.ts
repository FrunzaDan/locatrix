import { inject, Injectable, Signal, signal } from '@angular/core';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyePanels } from './gods-eye-panels.service';

/**
 * The camera of God's Eye: framing a place once its extent is known (from the search, the dossier, the table, a
 * scene), "Reset view" to the whole country, clear of the floating panels. The page binds its map.
 */
@Injectable()
export class GodsEyeCamera {
  private readonly geography = inject(GeographyStore);
  private readonly levels = inject(GodsEyeLevels);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly panels = inject(GodsEyePanels);

  private mapRef: Signal<ChoroplethMapComponent | undefined> = signal(undefined);
  /** Place to move the camera to as soon as its boundary is available. */
  private readonly pendingFit = signal<string | null>(null);

  /** Called once by the page with its map (a view query). */
  bind(map: Signal<ChoroplethMapComponent | undefined>): void {
    this.mapRef = map;
  }

  /** The page's map, once drawn. */
  map(): ChoroplethMapComponent | undefined {
    return this.mapRef();
  }

  /** Moves the camera to a place once its extent is known. */
  fitTo(id: string | null): void {
    if (id && this.geography.entity(id)?.level === this.levels.fineLevel()) {
      this.boundaries.fineBoundsWanted.set(true);
    }
    this.pendingFit.set(id);
  }

  /** Fits the camera to the place waiting for its polygon, once it is loaded (run in an effect). */
  fitPending(): void {
    const id = this.pendingFit();
    const map = this.map();
    if (!id || !map) {
      return;
    }
    const bounds = this.boundaries.placeBounds(id);
    if (bounds && map.fitBox(bounds, this.panels.fitPadding())) {
      this.pendingFit.set(null);
    }
  }

  /** "Reset view": the whole country, clear of the panels, north up. */
  resetView(): void {
    const box = this.levels.bbox();
    if (box) {
      this.map()?.fitBox(box, this.panels.fitPadding());
    }
  }
}
