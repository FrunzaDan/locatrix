import { formatNumber } from '../../../core/i18n/format';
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
import {
  MapFeatureLayer,
  MapPosition,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import {
  areaKeys,
  DRAW_ADD_KEY,
  DRAW_FINISH_KEY,
  DRAW_STOP_KEY,
  DRAW_UNDO_KEY,
  MEASURE_KEY,
} from '../../../shared/map/map-keys';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeLink } from '../gods-eye-link.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { CARD_PARAMS, GodsEyeCards } from '../gods-eye-cards.service';
import {
  AreaShape,
  areaKm2,
  enclosesArea,
  formatAreaParam,
  greatCircleKm,
  LngLat,
  MAX_VERTICES,
  measurePath,
  parseAreaParam,
  samePoint,
  sameShape,
} from './area-geometry';
import { areaLayers, km2Text, kmText } from './area-map';

/** What a click on the map draws while a tool is on (wave C, ADR-0075). */
export type AreaTool = 'circle' | 'polygon' | 'measure' | 'around';

/**
 * An area of interest drawn on God's Eye and its report, and a measured distance (wave C, ADR-0075). While a tool is
 * on, the map's clicks draw (`mapClick`) instead of selecting. A circle is a centre click then an edge click; a
 * polygon's corners are clicks, finished by clicking the first or the last corner again (a double-click) or Enter;
 * a measure's points likewise. The keyboard adds the centre of the map as the next point (`A`). The area is in the
 * link (`area=`); a measure is not. Finishing an area opens its report; selecting a place or a feature closes it.
 * `around` takes one click and lists what is nearest to it (`GodsEyeAroundComponent`); like a measure, not in the link.
 */
@Injectable()
export class GodsEyeArea {
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);
  private readonly place = inject(GodsEyePlace);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly cards = inject(GodsEyeCards);

  /** The tool drawing with the map's clicks; null when clicks select as usual. */
  readonly tool = signal<AreaTool | null>(null);
  /** The map's clicks draw (the page binds the map's `drawing`). */
  readonly drawing = computed(() => this.tool() !== null);
  /** The finished area (in the link). */
  readonly shape = signal<AreaShape | null>(null);
  /** The circle's centre, or the polygon's corners, while drawing one. */
  readonly draft = signal<readonly LngLat[]>([]);
  /** The measured line's points (kept when measuring stops, until Clear or a new measure). */
  readonly measurePoints = signal<readonly LngLat[]>([]);
  readonly measured = computed(() => measurePath(this.measurePoints()));
  /** Whether the area's report is shown (the area itself stays when it is closed). */
  private readonly reportShown = signal(false);
  /** The area report shows in the right column (before a feature card or the dossier). */
  readonly reportOpen = computed(() => this.shape() !== null && this.reportShown());
  /** The point whose surroundings were asked for; kept, with its mark on the map, until Clear or a new one. */
  readonly aroundPoint = signal<LngLat | null>(null);
  private readonly aroundShown = signal(false);
  readonly aroundOpen = computed(() => this.aroundPoint() !== null && this.aroundShown());
  /** The right column holds the area report or the list around a point. */
  readonly cardOpen = computed(() => this.reportOpen() || this.aroundOpen());
  /** The last drawing step, in one short sentence for the tools' polite status (one per action, never per move). */
  readonly said = signal('');
  /** Anything is drawn or being drawn. */
  readonly hasDrawing = computed(
    () =>
      this.shape() !== null ||
      this.draft().length > 0 ||
      this.measurePoints().length > 0 ||
      this.aroundPoint() !== null,
  );

  /** The page keys of drawing (`M` always; `A`, Enter, Backspace, Escape while a tool is on). */
  readonly keys = computed(() => areaKeys(this.drawing()));

  /** The area or measured line drawn, as map layers (between the transit layers and the live ones). */
  readonly layers = computed<MapFeatureLayer[]>(() =>
    areaLayers(
      {
        shape: this.shape(),
        draft: this.draft(),
        draftPolygon: this.tool() === 'polygon',
        measure: this.measurePoints(),
        around: this.aroundPoint(),
      },
      this.drawing() || this.hasDrawing(),
    ),
  );

  /** The area as the link sets it; the echo of this page's own write keeps the area drawn since. */
  private readonly asked = linkedSignal({
    source: () => ({ link: { area: this.link.query.area() }, deps: null }),
    computation: this.link.writes.follow<{ area: string | undefined }, null, AreaShape | null>(
      ({ area }) => parseAreaParam(area),
      () => untracked(() => this.shape()),
    ),
    equal: () => false,
  });

  constructor() {
    this.cards.register('area', () => this.closeReport(), inject(DestroyRef));
    // Selecting a place or a feature closes the report (the area stays): the dossier or the card takes its place.
    let last: { place: string | null; feature: unknown } | null = null;
    effect(() => {
      const place = this.place.selectedId();
      const feature = this.overlays.selectedFeature();
      untracked(() => {
        if (last && ((place && place !== last.place) || (feature && feature !== last.feature))) {
          this.closeReport();
        }
        last = { place, feature };
      });
    });
  }

  /** Switches a tool on (a second press switches it off). A new circle or polygon replaces the area once finished. */
  start(tool: AreaTool): void {
    if (this.tool() === tool) {
      this.cancel();
      return;
    }
    this.tool.set(tool);
    this.draft.set([]);
    if (tool === 'measure') {
      this.measurePoints.set([]);
    } else {
      this.closeReport();
    }
    this.said.set('');
  }

  /** Stops drawing: an unfinished circle or polygon is dropped; a measured line stays. */
  cancel(): void {
    this.tool.set(null);
    this.draft.set([]);
  }

  /** Removes what is drawn (the area, the measure) and closes the report. */
  clear(): void {
    this.tool.set(null);
    this.draft.set([]);
    this.shape.set(null);
    this.measurePoints.set([]);
    this.aroundPoint.set(null);
    this.closeReport();
    this.said.set(SAID_CLEARED);
  }

  /** A click on the map while a tool is on. */
  mapClick(position: MapPosition): void {
    this.addPoint(position, false);
  }

  /** The keyboard's click: the centre of the map as the next point. */
  addCentre(): void {
    const view = this.levels.currentView();
    if (view) {
      this.addPoint([round5(view.center[0]), round5(view.center[1])], true);
    }
  }

  /** Enter: finishes the polygon (3 corners or more) or the measure. */
  finish(): void {
    switch (this.tool()) {
      case 'polygon': {
        const ring = this.draft();
        if (!enclosesArea(ring)) {
          this.said.set(SAID_THREE_CORNERS);
          return;
        }
        this.finishShape({ kind: 'polygon', ring });
        return;
      }
      case 'measure':
        this.tool.set(null);
        this.said.set(measuredText(this.measured().totalKm));
        return;
      case 'circle':
        this.said.set(this.draft().length === 0 ? SAID_CIRCLE_CENTRE : SAID_CIRCLE_EDGE);
        return;
      case 'around':
        this.said.set(SAID_AROUND_POINT);
        return;
    }
  }

  /** Backspace: removes the last point clicked. */
  undo(): void {
    if (this.tool() === 'measure') {
      this.measurePoints.update((points) => points.slice(0, -1));
    } else if (this.tool()) {
      this.draft.update((points) => points.slice(0, -1));
    }
  }

  /** Closes the area's report or the list around a point; what is drawn stays. */
  closeReport(): void {
    this.reportShown.set(false);
    this.aroundShown.set(false);
  }

  /** Lists again what is around the point asked for. */
  openAround(): void {
    if (this.aroundPoint() !== null) {
      this.cards.opening('area');
      this.reportShown.set(false);
      this.aroundShown.set(true);
    }
  }

  /** Shows the area's report, in place of the card that is open. */
  openReport(): void {
    if (this.shape() !== null) {
      this.cards.opening('area');
      this.aroundShown.set(false);
      this.reportShown.set(true);
    }
  }

  /** One of the drawing's page keys, pressed on the focused map (the binding's first key). */
  onKey(key: string): void {
    switch (key) {
      case MEASURE_KEY.keys[0]:
        this.start('measure');
        break;
      case DRAW_ADD_KEY.keys[0]:
        this.addCentre();
        break;
      case DRAW_FINISH_KEY.keys[0]:
        this.finish();
        break;
      case DRAW_UNDO_KEY.keys[0]:
        this.undo();
        break;
      case DRAW_STOP_KEY.keys[0]:
        this.cancel();
        this.said.set(SAID_STOPPED);
        break;
    }
  }

  /** Its part of the link: `area` (null when none is drawn). */
  params(): Record<string, string | null> {
    const shape = this.shape();
    return { area: shape ? formatAreaParam(shape) : null };
  }

  /** Follows the link's `area` (an effect of the page); an invalid one is left out (see {@link linkProblem}). */
  followLink(): void {
    const asked = this.asked();
    untracked(() => {
      if (sameShape(asked, this.shape())) {
        return;
      }
      this.shape.set(asked);
      if (asked && this.tool() !== 'measure') {
        this.tool.set(null);
        this.draft.set([]);
      }
      // A link's area opens its report, unless the link also selects a place or a feature or opens another card (that
      // shows first).
      this.reportShown.set(
        asked !== null &&
          !this.place.selectedId() &&
          !this.overlays.selectedFeature() &&
          !CARD_PARAMS.some((param) => this.link.query[param]()),
      );
    });
  }

  /** The link's `area` when it is not a valid area (for the link notices); null otherwise. */
  linkProblem(): string | null {
    const area = this.link.query.area();
    return area && !parseAreaParam(area) ? area : null;
  }

  private addPoint(p: LngLat, keyboard: boolean): void {
    const tool = this.tool();
    if (tool === 'around') {
      this.aroundPoint.set(p);
      this.tool.set(null);
      this.openAround();
      this.said.set(SAID_AROUND);
      return;
    }
    // Before the map reports its view, no two clicks are taken for one point.
    const zoom = this.levels.currentView()?.zoom ?? MAX_ZOOM;
    if (tool === 'circle') {
      const centre = this.draft()[0];
      if (!centre) {
        this.draft.set([p]);
        this.said.set(SAID_CIRCLE_EDGE);
        return;
      }
      const radius = Number(greatCircleKm(centre, p).toFixed(3));
      if (radius > 0 && !samePoint(centre, p, zoom)) {
        this.finishShape({ kind: 'circle', center: centre, radiusKm: radius });
      }
      return;
    }
    if (tool !== 'polygon' && tool !== 'measure') {
      return;
    }
    const points = tool === 'polygon' ? this.draft() : this.measurePoints();
    const enough = points.length >= (tool === 'polygon' ? 3 : 2);
    const last = points[points.length - 1];
    // A click on the first corner closes a polygon; a second click on the last point is a double-click: finish.
    if (
      !keyboard &&
      enough &&
      (samePoint(last, p, zoom) || (tool === 'polygon' && samePoint(points[0], p, zoom)))
    ) {
      this.finish();
      return;
    }
    if (last && samePoint(last, p, zoom)) {
      return;
    }
    if (points.length >= MAX_VERTICES) {
      this.said.set(SAID_FULL);
      return;
    }
    const next = [...points, p];
    if (tool === 'polygon') {
      this.draft.set(next);
      this.said.set(cornerText(next.length));
    } else {
      this.measurePoints.set(next);
      this.said.set(
        next.length > 1 ? measuredText(measurePath(next).totalKm) : pointText(next.length),
      );
    }
  }

  private finishShape(shape: AreaShape): void {
    this.shape.set(shape);
    this.draft.set([]);
    this.tool.set(null);
    this.openReport();
    this.said.set(
      $localize`:Said by a screen reader when an area is drawn on God's Eye's map, e.g. "Area drawn, 452 km²; its report is open"@@area.said.drawn:Area drawn, ${km2Text(areaKm2(shape))}:area:; its report is open`,
    );
  }
}

/** Deeper than any map zoom: two clicks at one point only when they are within a few millimetres. */
const MAX_ZOOM = 30;

function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

const SAID_CLEARED = $localize`:Said by a screen reader when the drawing on God's Eye's map is cleared@@area.said.cleared:Drawing cleared`;
const SAID_STOPPED = $localize`:Said by a screen reader when drawing on God's Eye's map stops@@area.said.stopped:Drawing stopped`;
const SAID_THREE_CORNERS = $localize`:Said by a screen reader when a polygon is finished with fewer than 3 corners@@area.said.threeCorners:A polygon needs at least 3 corners, not all on one line`;
const SAID_CIRCLE_CENTRE = $localize`:Said by a screen reader, the next step of drawing a circle@@area.said.circleCentre:Add the circle's centre first`;
const SAID_CIRCLE_EDGE = $localize`:Said by a screen reader, the next step of drawing a circle after its centre@@area.said.circleEdge:Centre set; now add a point on the edge`;
const SAID_AROUND_POINT = $localize`:Said by a screen reader when Enter is pressed before a point is chosen for the list of what is around it@@area.said.aroundPoint:Choose a point first`;
const SAID_AROUND = $localize`:Said by a screen reader when a point is chosen for the list of what is around it@@area.said.around:Point set; what is around it is listed`;
const SAID_FULL = $localize`:Said by a screen reader when no more points can be added to a drawing, e.g. "(50 at most)"@@area.said.full:No more points can be added (${formatNumber(MAX_VERTICES)}:max: at most)`;

function cornerText(n: number): string {
  return $localize`:Said by a screen reader when a polygon's corner is added, e.g. "Corner 3 added"@@area.said.corner:Corner ${formatNumber(n)}:n: added`;
}

function pointText(n: number): string {
  return $localize`:Said by a screen reader when a measuring point is added, e.g. "Point 1 added"@@area.said.point:Point ${formatNumber(n)}:n: added`;
}

function measuredText(km: number): string {
  return $localize`:Said by a screen reader, the measured length, e.g. "12.4 km in a straight line"@@area.said.measured:${kmText(km)}:distance: in a straight line`;
}
