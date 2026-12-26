import { inject, Injectable, Signal, signal, untracked } from '@angular/core';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { GodsEyePanels } from './gods-eye-panels.service';
import { GodsEyePlace } from './gods-eye-place.service';
import { parseView } from './map-url-state';

/**
 * The camera of God's Eye: framing a place once its extent is known (from the search, the dossier, the table, a
 * scene, a link without a view), "Reset view" to the whole country, clear of the floating panels. The page binds its map.
 */
@Injectable()
export class GodsEyeCamera {
  private readonly geography = inject(GeographyStore);
  private readonly levels = inject(GodsEyeLevels);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly panels = inject(GodsEyePanels);
  private readonly link = inject(GodsEyeLink);
  private readonly place = inject(GodsEyePlace);

  private mapRef: Signal<ChoroplethMapComponent | undefined> = signal(undefined);
  /** Place to move the camera to as soon as its boundary is available. */
  private readonly pendingFit = signal<string | null>(null);
  /** The opening link names a place and no view: it is framed once, as a chosen place is; null before the link is read. */
  private framesLinked: boolean | null = null;

  private readonly moved = signal(0);
  /** Counts the page's own moves to a place, a link's view or the whole country: what waits to move the map gives way. */
  readonly moves = this.moved.asReadonly();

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
    this.moved.update((n) => n + 1);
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
    if (bounds && map.fitBox(bounds, this.panels.fitPadding(true))) {
      this.pendingFit.set(null);
    }
  }

  /** Frames the opening link's place when the link has no view of its own (run in an effect; once). */
  frameLinkedPlace(): void {
    const id = this.place.selectedId();
    const loaded = this.geography.entities().length > 0 && this.levels.boundaryLevels().length > 0;
    untracked(() => {
      this.framesLinked ??= !!this.link.query.place() && !parseView(this.link.query.view());
      if (this.framesLinked && loaded) {
        this.framesLinked = false;
        this.fitTo(id);
      }
    });
  }

  /**
   * Back or Forward within the page: the camera of the link landed on (its view, else its place, else the country).
   * The link is given: the router hands it to the page's inputs only a moment later.
   */
  showLinked(link: { readonly view?: string; readonly place?: string }): void {
    const view = parseView(link.view);
    const entity = this.geography.entity(this.geography.currentId(link.place));
    const place = entity && this.levels.boundaryLevels().includes(entity.level) ? entity.id : null;
    this.fitTo(view ? null : place);
    // Known at once, so the page does not write the view it leaves into this link while the camera flies.
    this.levels.currentView.set(view);
    if (view) {
      this.map()?.flyToView(view);
    } else if (!place) {
      this.resetView();
    }
  }

  /** "Reset view": the whole country, clear of the panels, north up. */
  resetView(): void {
    this.moved.update((n) => n + 1);
    const box = this.levels.bbox();
    if (box) {
      this.map()?.fitBox(box, this.panels.fitPadding());
    }
  }
}
