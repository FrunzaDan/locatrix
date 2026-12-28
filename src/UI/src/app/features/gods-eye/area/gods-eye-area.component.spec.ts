import { Observable, of } from 'rxjs';
import { BoundaryCollection } from '../../../interfaces/geography';
import { FakeDataSource, testCatalog, testDataset } from '../../../testing/fake-data-source';
import { OverlayDataSource } from '../../../testing/gods-eye-overlay-data';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { GodsEyeArea } from './gods-eye-area.service';

// The drawing tools in the layer panel and the area report (wave C, ADR-0075), on the page.

/** Testland's two regions as squares side by side: North (XX1) west of 0.5°, South (XX2) east of it. */
function squares(): Observable<BoundaryCollection> {
  const square = (id: string, name: string, w: number, e: number) => ({
    type: 'Feature' as const,
    id,
    properties: { id, name },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        [
          [w, 0],
          [e, 0],
          [e, 1],
          [w, 1],
          [w, 0],
        ],
      ],
    },
  });
  return of({
    type: 'FeatureCollection',
    features: [square('XX1', 'North', 0, 0.5), square('XX2', 'South', 0.5, 1)],
  });
}

class SquaresDataSource extends OverlayDataSource {
  override boundaries(): Observable<BoundaryCollection> {
    return squares();
  }
}

/** The regions with a ratio of people that does not add up (aggregation none). */
class RatioDataSource extends FakeDataSource {
  constructor() {
    super(
      testCatalog([
        testDataset({
          id: 'xx-ratio',
          indicators: [{ ...testDataset().indicators[0], aggregation: 'none' }],
        }),
      ]),
    );
  }

  override boundaries(): Observable<BoundaryCollection> {
    return squares();
  }
}

/** A polygon around North and over half of South; Hilltop (0.2, 0.8) inside, Valley (0.6, 0.3) outside. */
const AREA = 'p:-0.1 -0.1;0.55 -0.1;0.55 1.1;-0.1 1.1';

describe("God's Eye area tools and report", () => {
  const panel = (el: HTMLElement) => el.querySelector('lx-gods-eye-area-tools') as HTMLElement;
  const report = (el: HTMLElement) =>
    el.querySelector('[aria-label="Area report"]') as HTMLElement | null;
  const button = (root: HTMLElement, text: string) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;

  it('reports a linked area: its size, a layer inside, the places wholly and partly inside, a total', async () => {
    const { el } = await openGodsEye(
      `/gods-eye?layer=xx-population/population&period=2024&overlays=xx-stations&area=${encodeURIComponent(AREA)}`,
      new SquaresDataSource(),
    );
    const r = report(el)!;
    expect(r).not.toBeNull();
    expect(r.querySelector('h2')?.textContent).toContain('Area report');
    expect(r.textContent).toContain('Polygon, 4 corners');
    // 0.65° × 1.2° near the equator: about 9,640 km².
    expect(r.textContent).toMatch(/Area: 9,6\d\d km²/);
    expect(r.querySelector('[data-testid="area-layer-count"]')?.textContent).toContain('1 inside');
    const inside = r.querySelector('[data-testid="area-inside"]')!;
    expect(inside.textContent).toContain('North');
    expect(inside.textContent).toContain('100');
    expect(r.querySelector('[data-testid="area-partly"]')?.textContent).toContain('South');
    expect(r.textContent).toContain('Wholly inside (1)');
    expect(r.textContent).toContain('Partly inside (1)');
    // Population adds up: the total of the places wholly inside, said how it is made.
    expect(r.querySelector('[data-testid="area-total"]')?.textContent).toContain('100');
    expect(r.textContent).toContain(
      'Computed in the browser from Test statistics, places wholly inside.',
    );
    // The tools say what is drawn; Report is offered once the report is closed.
    expect(panel(el).querySelector('[data-testid="area-shape-line"]')?.textContent).toContain(
      'Polygon, 4 corners',
    );
  });

  it('gives no total for an indicator that does not add up', async () => {
    const { el } = await openGodsEye(
      `/gods-eye?layer=xx-ratio/population&period=2024&area=${encodeURIComponent(AREA)}`,
      new RatioDataSource(),
    );
    const r = report(el)!;
    expect(r.querySelector('[data-testid="area-inside"]')?.textContent).toContain('North');
    expect(r.querySelector('[data-testid="area-total"]')).toBeNull();
  });

  it('draws a circle with the tools: Circle is pressed, clicks draw, the report opens and the link has it', async () => {
    const { el, stable, router, state, map } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&period=2024',
      new SquaresDataSource(),
    );
    const tools = panel(el);
    const circle = button(tools, 'Circle');
    expect(circle.getAttribute('aria-pressed')).toBe('false');
    circle.click();
    await stable();
    expect(circle.getAttribute('aria-pressed')).toBe('true');
    expect(tools.textContent).toContain('Click the centre, then a point on the edge.');
    expect(map().drawing()).toBe(true);
    map().mapClicked.emit([0.25, 0.5]);
    await stable();
    expect(tools.textContent).toContain('Click a point on the edge to set the radius.');
    // The radius to the mouse pointer, while the edge is chosen.
    state(GodsEyeViewport).cursor.set([0.25, 0.6]);
    await stable();
    expect(tools.textContent).toContain('Radius 11.1 km (straight line)');
    map().mapClicked.emit([0.25, 0.6]);
    await stable();
    expect(map().drawing()).toBe(false);
    expect(state(GodsEyeArea).shape()).toEqual({
      kind: 'circle',
      center: [0.25, 0.5],
      radiusKm: 11.12,
    });
    expect(report(el)?.textContent).toContain('Circle, radius 11.1 km (straight line)');
    expect(decodeURIComponent(router.url)).toContain('area=c:0.25,0.5,11.12');
    // Close keeps the area; Report opens it again; Clear removes it from the map and the link.
    (report(el)!.querySelector('[aria-label^="Close the report"]') as HTMLButtonElement).click();
    await stable();
    expect(report(el)).toBeNull();
    button(tools, 'Report').click();
    await stable();
    expect(report(el)).not.toBeNull();
    button(tools, 'Clear').click();
    await stable();
    expect(report(el)).toBeNull();
    expect(router.url).not.toContain('area=');
  });

  it('measures with the tools and the keyboard path, and lists M and the drawing keys for the map', async () => {
    const { el, stable, map, state } = await openGodsEye(
      '/gods-eye?view=25,45,10',
      new SquaresDataSource(),
    );
    // The map reports its view once drawn (no WebGL here): the centre the keyboard adds.
    state(GodsEyeLevels).currentView.set({ center: [25, 45], zoom: 10, pitch: 0, bearing: 0 });
    expect(
      map()
        .extraKeys()
        .some((k) => k.keys[0] === 'm'),
    ).toBe(true);
    map().extraKey.emit('m');
    await stable();
    expect(
      map()
        .extraKeys()
        .some((k) => k.keys[0] === 'enter'),
    ).toBe(true);
    const tools = panel(el);
    button(tools, "Add the map's centre").click();
    map().mapClicked.emit([25, 46]);
    await stable();
    expect(tools.querySelector('[data-testid="area-measure-total"]')?.textContent).toContain(
      '111 km',
    );
    expect(tools.textContent).toContain('Straight-line (great-circle) distance, not by road.');
    // Escape on the focused map stops measuring; the line stays and is not in the link.
    map().extraKey.emit('escape');
    await stable();
    expect(map().drawing()).toBe(false);
    expect(tools.querySelector('[data-testid="area-measure-total"]')).not.toBeNull();
  });

  it('ignores an invalid area in the link and says so', async () => {
    const { el, router } = await openGodsEye('/gods-eye?area=c:1,2', new SquaresDataSource());
    expect(report(el)).toBeNull();
    expect(el.textContent).toContain('“c:1,2” is not an area');
    expect(router.url).not.toContain('area=');
  });

  it('gives the focus to the map when the report is closed or the area cleared', async () => {
    const { el, stable } = await openGodsEye(
      `/gods-eye?area=${encodeURIComponent(AREA)}`,
      new SquaresDataSource(),
    );
    document.body.append(el);
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    el.querySelector('lx-choropleth-map')!.append(canvas);
    const press = async (b: HTMLElement) => {
      b.focus();
      b.click();
      await stable();
    };
    await press(report(el)!.querySelector<HTMLElement>('header button')!);
    expect(document.activeElement).toBe(canvas);
    button(panel(el), 'Report').click();
    await stable();
    await press(button(report(el)!, 'Clear'));
    expect(document.activeElement).toBe(canvas);
    el.remove();
  });
});
