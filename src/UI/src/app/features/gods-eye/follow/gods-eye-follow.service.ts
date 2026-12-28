import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { CATEGORICAL } from '../../../core/theme/palette';
import type {
  MapFeatureLayer,
  MapFeatureRef,
  MapPosition,
  MapView,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import { reducedMotion } from '../../../shared/ui/motion';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeCards } from '../gods-eye-cards.service';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import type { ScheduledVehicle } from '../timetable/scheduled-vehicle';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';
import { TRANSIT_VEHICLES_LAYER } from '../transit/transit-map';
import { centreAbove } from './centre-above';
import { ClockLoan } from './clock-loan';
import { trailOf, vehicleProgress } from './vehicle-progress';

/** Map layer of the followed vehicle's trail. */
export const FOLLOW_TRAIL_LAYER = 'follow-trail';

/** How many centred positions are remembered to tell the camera's own moves from the reader's. */
const REMEMBERED = 8;

/** Said in the trail's tooltip. */
const TRAIL_TEXT = $localize`:Map tooltip of the dashed line through the stops a followed vehicle has passed@@follow.trail.describe:Stops passed, joined by straight lines, not the route`;
const TRACK_TRAIL_TEXT = $localize`:Map tooltip of the dashed line along the railway through the stops a followed train has passed@@follow.trail.track:Stops passed, along the railway line as mapped in OpenStreetMap`;
const NOT_LIVE = $localize`:Map tooltip line of a scheduled vehicle's trail@@follow.trail.notLive:Scheduled by the timetable, not live`;
const ROUTE_TRAIL_TEXT = $localize`:Map tooltip of the dashed line along its route through the stops a followed bus or tram has passed@@follow.trail.route:Stops passed, along the route published with the timetable`;
/** One function per kind for every clock tick, so the trail's layer stays the same. */
const trailTexts =
  (onLine: string): MapFeatureLayer['describe'] =>
  (p) => [p['track'] ? onLine : TRAIL_TEXT, NOT_LIVE];
const DESCRIBE_TRAIL: Readonly<Record<ScheduledVehicle['kind'], MapFeatureLayer['describe']>> = {
  train: trailTexts(TRACK_TRAIL_TEXT),
  transit: trailTexts(ROUTE_TRAIL_TEXT),
};

/**
 * Wave B (ADR-0074), agent B5: a scheduled train or city vehicle picked on God's Eye, its card, and the camera that
 * follows it while the clock moves: every clock change puts the vehicle at the centre (once a second under reduced
 * motion, as the clock itself steps), the first time with a short flight. The reader dragging or zooming the map stops
 * it (`FollowGesturesDirective`; with the clock paused, also any move that ends away from the vehicle). While followed, a dashed trail joins the stops already passed.
 */
@Injectable()
export class GodsEyeFollow {
  private readonly clock = inject(TimetableClock);
  private readonly transit = inject(GodsEyeTransit);
  private readonly camera = inject(GodsEyeCamera);
  private readonly levels = inject(GodsEyeLevels);
  private readonly panels = inject(GodsEyePanels);

  /** The vehicle picked on the map (its layer and id). */
  readonly picked = signal<MapFeatureRef | null>(null);
  /** The camera follows the picked vehicle. */
  readonly following = signal(false);
  /** The pointer is down on the map: the camera waits, or each tick would end a drag before it starts. */
  readonly held = signal(false);

  /** The picked vehicle under way now: a train from the clock, a city vehicle looked up alone (not the whole list). */
  private readonly found = computed<ScheduledVehicle | null>(() => {
    const ref = this.picked();
    if (!ref) {
      return null;
    }
    if (this.isTransit(ref)) {
      return this.transit.vehicle(ref.featureId);
    }
    return (
      this.clock.vehicles().find((v) => v.layerId === ref.layerId && v.id === ref.featureId) ?? null
    );
  });

  /**
   * The picked vehicle as the clock has it now; once it no longer runs, the one last seen (the card says it is not
   * running) so the card does not vanish; null when none is picked.
   */
  readonly selected = linkedSignal<
    { ref: MapFeatureRef | null; found: ScheduledVehicle | null },
    ScheduledVehicle | null
  >({
    source: () => ({ ref: this.picked(), found: this.found() }),
    computation: ({ ref, found }, previous) => {
      if (!ref) {
        return null;
      }
      if (found) {
        return found;
      }
      const last = previous?.value ?? null;
      return last && last.layerId === ref.layerId && last.id === ref.featureId ? last : null;
    },
  });
  /** The picked vehicle is under way at the clock's time. */
  readonly running = computed(() => this.found() !== null);
  /** Where the timetable puts it now (stops passed, next stop); null when it does not run. */
  readonly progress = computed(() => {
    const vehicle = this.found();
    return vehicle ? vehicleProgress(vehicle, this.clock.seconds()) : null;
  });

  /** The vehicle followed and how many stops it has passed: what its trail depends on, unlike the clock's time. */
  private readonly trailKey = computed(() => {
    const vehicle = this.found();
    const progress = this.progress();
    return this.following() && vehicle && progress
      ? `${vehicle.layerId}|${vehicle.id}|${progress.passed.length}`
      : null;
  });
  /** The trail of stops passed while following; its lines are built only when it changes. */
  private readonly trail = computed(() => {
    const key = this.trailKey();
    this.clock.tracks();
    return untracked(() => {
      const vehicle = this.found();
      const progress = this.progress();
      return key && vehicle && progress
        ? trailOf(progress.passed, vehicle.id, vehicle.label)
        : null;
    });
  });

  /** The map layer of the trail, in the colour of the vehicle's own layer; empty unless followed. */
  readonly layers = computed<MapFeatureLayer[]>(() => {
    const data = this.trail();
    const vehicle = this.found();
    if (!data || !vehicle || data.features.length === 0) {
      return [];
    }
    const own = [...this.clock.layers(), ...this.transit.layers()].find(
      (l) => l.id === vehicle.layerId,
    );
    return [
      {
        id: FOLLOW_TRAIL_LAYER,
        kind: 'line',
        data,
        color: own?.color ?? CATEGORICAL[6],
        describe: DESCRIBE_TRAIL[vehicle.kind],
        dashed: true,
        noCard: true,
      },
    ];
  });

  // The positions the camera was sent to, newest last (the reader's moves end elsewhere).
  private readonly sent: MapPosition[] = [];
  /** The view reported before following began: not the reader's move away from the vehicle. */
  private startView: MapView | null = null;
  private easing = false;
  private eased = false;

  /** The clock and the switches, lent to a card for the vehicle it follows, or to the whole day played. */
  readonly loan = new ClockLoan();
  /**
   * While a card's vehicle is followed: the clock as the reader had set it, which that card and its link keep to. Null
   * when no card has moved the clock, or once the reader has.
   */
  readonly askedClock = this.loan.asked;
  /** The trains are on the map only because a card follows one of them. */
  readonly trainsLent = this.loan.trains;

  constructor() {
    inject(GodsEyeCards).register('vehicle', () => this.clear(), inject(DestroyRef));
    // Each clock change puts the followed vehicle at the centre.
    const target = computed(() =>
      this.following() && this.running() && !this.held()
        ? (this.selected()?.position ?? null)
        : null,
    );
    effect(() => {
      const position = target();
      if (position) {
        untracked(() => this.centre(position));
      } else if (!this.following()) {
        this.easing = false;
        this.eased = false;
      }
    });
    // The picked vehicle's layer is switched off: its card goes with it.
    effect(() => {
      const ref = this.picked();
      if (ref && !(this.isTransit(ref) ? this.transit.enabled() : this.clock.enabled())) {
        untracked(() => this.clear());
      }
    });
    // A move that ended away from every position sent was the reader's: stop following.
    effect(() => {
      const view = this.levels.currentView();
      if (!view) {
        return;
      }
      untracked(() => {
        if (!this.following() || this.sent.length === 0 || view === this.startView) {
          return;
        }
        const tolerance = Math.max(0.0002, 5.6 / 2 ** view.zoom);
        const ours = this.sent.some(
          (p) =>
            Math.abs(p[0] - view.center[0]) <= tolerance &&
            Math.abs(p[1] - view.center[1]) <= tolerance,
        );
        if (ours) {
          this.easing = false;
        } else {
          this.following.set(false);
        }
      });
    });
  }

  /** Whether a map layer's features are scheduled vehicles this service selects (the page routes their clicks here). */
  owns(layerId: string): boolean {
    return layerId === TIMETABLE_TRAINS_LAYER || layerId === TRANSIT_VEHICLES_LAYER;
  }

  select(ref: MapFeatureRef): void {
    const current = this.picked();
    if (current?.layerId !== ref.layerId || current.featureId !== ref.featureId) {
      this.following.set(false);
    }
    this.picked.set(ref);
  }

  /**
   * Follows a vehicle of a card (a station's, a trip's, a city stop's). `prepare` switches its layer on and moves the
   * clock; when the vehicle's card closes both are as they were before, unless the reader has changed them meanwhile.
   */
  followFrom(ref: MapFeatureRef, prepare: () => void): void {
    if (this.loan.by() === 'day') {
      // The day played ends here; what it found is put back when this card closes.
      this.clock.pause();
    }
    this.loan.take('card', prepare);
    this.select(ref);
    if (!this.following()) {
      this.toggleFollow();
    }
  }

  /** The reader switched the trains themselves: they are not switched off when the card closes. */
  keepTrains(): void {
    this.loan.keepTrains();
  }

  clear(): void {
    this.stop();
    this.picked.set(null);
    this.loan.giveBack('card');
  }

  /** The camera stops following; the card stays. */
  stop(): void {
    this.following.set(false);
  }

  /** "Follow" on or off. */
  toggleFollow(): void {
    this.sent.length = 0;
    this.startView = this.levels.currentView();
    this.following.update((on) => !on);
  }

  private isTransit(ref: MapFeatureRef): boolean {
    return ref.layerId === TRANSIT_VEHICLES_LAYER;
  }

  private centre(position: MapPosition): void {
    const map = this.camera.map();
    if (!map) {
      return;
    }
    if (this.easing) {
      return;
    }
    const view = this.levels.currentView();
    const centre = view ? this.clearOfCard(position, view) : position;
    this.remember(centre);
    if (!this.eased) {
      this.eased = true;
      if (view && !reducedMotion()) {
        this.easing = true;
        map.flyToView({ ...view, center: centre });
        return;
      }
    }
    map.centerOn(centre);
  }

  /** The centre that shows the vehicle: on a narrow screen its card covers the middle of the map, so it stands above it. */
  private clearOfCard(position: MapPosition, view: MapView): MapPosition {
    if (!this.panels.narrow()) {
      return position;
    }
    const { top, bottom } = this.panels.fitPadding(true);
    return centreAbove(position, view, (bottom - top) / 2);
  }

  private remember(position: MapPosition): void {
    this.sent.push(position);
    if (this.sent.length > REMEMBERED) {
      this.sent.shift();
    }
  }
}
