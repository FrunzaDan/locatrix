import { DestroyRef, signal, Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OverlayCollection } from '../../../interfaces/catalog';
import {
  MapFeatureRef,
  MapView,
} from '../../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeLink, GodsEyeQuery } from '../gods-eye-link.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { CARD_PARAMS, GodsEyeCard, GodsEyeCards } from '../gods-eye-cards.service';
import { AREA_LINES_LAYER, AREA_POINTS_LAYER, AREA_SHAPE_LAYER } from './area-map';
import { GodsEyeArea } from './gods-eye-area.service';

describe('GodsEyeArea', () => {
  /** The link's parameters the area reads. */
  const query = (area: Signal<string | undefined>, others: Record<string, string> = {}) =>
    ({
      area,
      ...Object.fromEntries(CARD_PARAMS.map((p) => [p, signal(others[p])])),
    }) as unknown as GodsEyeQuery;

  function setup(areaLink?: string, others: Record<string, string> = {}) {
    const area = signal<string | undefined>(areaLink);
    const view = signal<MapView | null>({ center: [25, 45], zoom: 10, pitch: 0, bearing: 0 });
    const place = signal<string | null>(null);
    const feature = signal<MapFeatureRef | null>(null);
    TestBed.configureTestingModule({
      providers: [
        GodsEyeArea,
        GodsEyeLink,
        { provide: GodsEyeLevels, useValue: { currentView: view } },
        { provide: GodsEyePlace, useValue: { selectedId: place } },
        { provide: GodsEyeOverlays, useValue: { selectedFeature: feature } },
      ],
    });
    const link = TestBed.inject(GodsEyeLink);
    link.bind(query(area, others));
    const service = TestBed.inject(GodsEyeArea);
    TestBed.tick();
    return { service, area, view, place, feature, link };
  }

  it('draws a circle from a centre click and an edge click, opens its report and writes the link', () => {
    const { service } = setup();
    expect(service.layers()).toEqual([]);
    service.start('circle');
    expect(service.drawing()).toBe(true);
    expect(service.layers().map((l) => l.id)).toEqual([
      AREA_SHAPE_LAYER,
      AREA_LINES_LAYER,
      AREA_POINTS_LAYER,
    ]);
    expect(service.layers().every((l) => l.noCard)).toBe(true);
    service.mapClick([25, 45]);
    expect(service.said()).toContain('Centre set');
    // A second click at the centre (a double-click) does not make a circle of no size.
    service.mapClick([25.0001, 45]);
    expect(service.shape()).toBeNull();
    service.mapClick([25, 45.1]);
    expect(service.tool()).toBeNull();
    expect(service.shape()).toEqual({ kind: 'circle', center: [25, 45], radiusKm: 11.12 });
    expect(service.reportOpen()).toBe(true);
    expect(service.params()).toEqual({ area: 'c:25,45,11.12' });
    expect(service.said()).toContain('Area drawn, 388.5 km²');
  });

  it('draws a polygon: clicks add corners, a click on the first corner or a double-click finishes', () => {
    const { service } = setup();
    service.start('polygon');
    service.mapClick([25, 45]);
    service.mapClick([25.5, 45]);
    // Two corners only: a click on the first does not finish.
    service.mapClick([25, 45]);
    expect(service.draft().length).toBe(3);
    service.undo();
    service.mapClick([25.5, 45.5]);
    expect(service.draft().length).toBe(3);
    service.mapClick([25.00001, 45.00001]);
    expect(service.shape()).toEqual({
      kind: 'polygon',
      ring: [
        [25, 45],
        [25.5, 45],
        [25.5, 45.5],
      ],
    });
    expect(service.params()['area']).toBe('p:25 45;25.5 45;25.5 45.5');

    // A new polygon replaces it once finished; the double-click (two clicks at one point) finishes it.
    service.start('polygon');
    expect(service.reportOpen()).toBe(false);
    service.mapClick([26, 45]);
    service.mapClick([26.5, 45]);
    service.mapClick([26.5, 45.5]);
    service.mapClick([26.5, 45.5]);
    expect(service.shape()?.kind).toBe('polygon');
    expect(service.params()['area']).toBe('p:26 45;26.5 45;26.5 45.5');
    expect(service.reportOpen()).toBe(true);
  });

  it('takes the place of the card that is open once an area is finished or a point is asked about', () => {
    const { service } = setup();
    const closed: GodsEyeCard[] = [];
    for (const card of ['trip', 'stop', 'vehicle'] as const) {
      TestBed.inject(GodsEyeCards).register(
        card,
        () => closed.push(card),
        TestBed.inject(DestroyRef),
      );
    }
    service.start('circle');
    service.mapClick([25, 45]);
    expect(closed).toEqual([]);
    service.mapClick([25, 45.1]);
    expect(closed).toEqual(['trip', 'stop', 'vehicle']);
    expect(service.reportOpen()).toBe(true);
    service.start('around');
    service.mapClick([25, 45]);
    expect(closed.length).toBe(6);
    expect(service.aroundOpen()).toBe(true);
  });

  it('opens a linked area without its report when the link opens another card', () => {
    for (const others of [{ tfrom: '1' }, { stop: 'city/2' }] as Record<string, string>[]) {
      const { service } = setup('c:25,45,10', others);
      service.followLink();
      expect([service.shape() !== null, service.reportOpen()]).toEqual([true, false]);
      TestBed.resetTestingModule();
    }
  });

  it('finishes with Enter only with 3 corners not on one line; Escape drops an unfinished polygon', () => {
    const { service } = setup();
    service.start('polygon');
    service.mapClick([25, 45]);
    service.mapClick([25.5, 45]);
    service.onKey('enter');
    expect(service.shape()).toBeNull();
    expect(service.said()).toContain('at least 3 corners');
    service.mapClick([26, 45]);
    service.onKey('enter');
    expect(service.shape()).toBeNull();
    service.onKey('escape');
    expect(service.tool()).toBeNull();
    expect(service.draft()).toEqual([]);
  });

  it('measures legs and the total in a straight line; the line stays when measuring stops', () => {
    const { service } = setup();
    service.onKey('m');
    expect(service.tool()).toBe('measure');
    service.mapClick([0, 0]);
    expect(service.said()).toBe('Point 1 added');
    service.mapClick([0, 1]);
    service.mapClick([0, 3]);
    expect(service.measured().legs.length).toBe(2);
    expect(service.measured().totalKm).toBeCloseTo(333.585, 2);
    expect(service.said()).toBe('334 km in a straight line');
    service.onKey('enter');
    expect(service.tool()).toBeNull();
    expect(service.measurePoints().length).toBe(3);
    // A measure is not in the link.
    expect(service.params()).toEqual({ area: null });
    // Two legs, each with its length in its tooltip.
    const lines = service.layers().find((l) => l.id === AREA_LINES_LAYER)!;
    const legs = (lines.data as OverlayCollection).features;
    expect(legs.length).toBe(2);
    expect(lines.describe(legs[1].properties)).toEqual(['222 km, straight-line distance']);
    service.clear();
    expect(service.layers()).toEqual([]);
  });

  it('adds the centre of the map from the keyboard, never finishing on a repeat', () => {
    const { service, view } = setup();
    service.start('polygon');
    service.onKey('a');
    service.onKey('a');
    expect(service.draft()).toEqual([[25, 45]]);
    view.set({ center: [25.123456789, 45], zoom: 10, pitch: 0, bearing: 0 });
    service.onKey('a');
    view.set({ center: [25.2, 45.2], zoom: 10, pitch: 0, bearing: 0 });
    service.onKey('a');
    service.onKey('backspace');
    expect(service.draft()).toEqual([
      [25, 45],
      [25.12346, 45],
    ]);
    view.set({ center: [25.2, 45.2], zoom: 10, pitch: 0, bearing: 0 });
    service.onKey('a');
    service.onKey('enter');
    expect(service.shape()?.kind).toBe('polygon');
  });

  it('offers the drawing keys only while a tool is on', () => {
    const { service } = setup();
    expect(service.keys().map((k) => k.keys[0])).toEqual(['m']);
    service.start('circle');
    expect(service.keys().map((k) => k.keys[0])).toEqual([
      'a',
      'enter',
      'backspace',
      'escape',
      'm',
    ]);
    // A second press switches the tool off.
    service.start('circle');
    expect(service.drawing()).toBe(false);
  });

  it('follows the link, ignores the echo of its own write, and leaves an invalid area out', () => {
    const { service, area, link } = setup('c:25,45,10');
    service.followLink();
    expect(service.shape()).toEqual({ kind: 'circle', center: [25, 45], radiusKm: 10 });
    expect(service.reportOpen()).toBe(true);

    // The page draws another circle and writes it; the router's echo keeps it.
    service.start('circle');
    service.mapClick([26, 45]);
    service.mapClick([26, 45.1]);
    link.writes.remember(service.params());
    area.set(service.params()['area']!);
    TestBed.tick();
    service.followLink();
    expect(service.shape()).toEqual({ kind: 'circle', center: [26, 45], radiusKm: 11.12 });

    // Back to the first link (from outside): its area again.
    link.writes.forget();
    area.set('c:25,45,10');
    service.followLink();
    expect(service.shape()).toEqual({ kind: 'circle', center: [25, 45], radiusKm: 10 });
    expect(service.linkProblem()).toBeNull();

    area.set('c:25,45');
    service.followLink();
    expect(service.shape()).toBeNull();
    expect(service.linkProblem()).toBe('c:25,45');
  });

  it('closes the report when a place or a feature is selected, keeping the area', () => {
    const { service, place, feature } = setup('p:25 45;25.5 45;25.5 45.5');
    service.followLink();
    expect(service.reportOpen()).toBe(true);
    place.set('XX1');
    TestBed.tick();
    expect(service.reportOpen()).toBe(false);
    expect(service.shape()).not.toBeNull();
    service.openReport();
    expect(service.reportOpen()).toBe(true);
    feature.set({ layerId: 'xx-stations', featureId: 's1' });
    TestBed.tick();
    expect(service.reportOpen()).toBe(false);
  });

  it('opens a linked area without its report when the link also selects a place', () => {
    const area = signal<string | undefined>('c:25,45,10');
    TestBed.configureTestingModule({
      providers: [
        GodsEyeArea,
        GodsEyeLink,
        { provide: GodsEyeLevels, useValue: { currentView: signal(null) } },
        { provide: GodsEyePlace, useValue: { selectedId: signal('XX1') } },
        { provide: GodsEyeOverlays, useValue: { selectedFeature: signal(null) } },
      ],
    });
    TestBed.inject(GodsEyeLink).bind(query(area));
    const service = TestBed.inject(GodsEyeArea);
    service.followLink();
    expect(service.shape()).not.toBeNull();
    expect(service.reportOpen()).toBe(false);
  });
});
