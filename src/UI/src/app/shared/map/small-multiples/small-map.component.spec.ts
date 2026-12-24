import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BoundaryFeature } from '../../../interfaces/geography';
import { provideFakeData } from '../../../testing/fake-data-source';
import { quantileScale } from '../../colour/color-scale';
import { placeLink } from '../../url/app-links';
import { PointedPlace } from '../../pointed-place/pointed-place.service';
import { SmallMapComponent } from './small-map.component';

const square = (id: string, name: string, x: number): BoundaryFeature => ({
  type: 'Feature',
  id,
  properties: { id, name },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [x, 0],
        [x + 1, 0],
        [x + 1, 1],
        [x, 1],
        [x, 0],
      ],
    ],
  },
});
const FEATURES = [square('B', 'South', 1), square('A', 'North', 0), square('C', 'East', 2)];

async function render(linked = true) {
  TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] });
  const fixture = TestBed.createComponent(SmallMapComponent);
  const values = new Map([
    ['A', 10],
    ['B', 20],
  ]);
  fixture.componentRef.setInput('features', FEATURES);
  fixture.componentRef.setInput('values', values);
  fixture.componentRef.setInput('scale', quantileScale([...values.values()]));
  fixture.componentRef.setInput('format', (v: number) => `${v} u`);
  fixture.componentRef.setInput('label', 'Regions by test');
  fixture.componentRef.setInput('linkOf', linked ? placeLink : null);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const picks: string[] = [];
  fixture.componentInstance.pick.subscribe((id) => picks.push(id));
  return { fixture, el, picks };
}

describe('SmallMapComponent', () => {
  it('draws every feature as an SVG path, grey without a value, the drawing hidden from screen readers', async () => {
    const { el } = await render();
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    const paths = [...el.querySelectorAll<SVGPathElement>('path.place')];
    expect(paths).toHaveLength(3);
    const fills = paths.map((p) => p.getAttribute('fill'));
    // East has no value: the no-data grey, unlike the two coloured places.
    expect(fills[2]).not.toBe(fills[0]);
    expect(new Set(fills).size).toBe(3);
  });

  it('lists the places by name with their values as links, one tab stop', async () => {
    const { el } = await render();
    const list = el.querySelector('ul.list')!;
    expect(list.getAttribute('aria-label')).toBe('Regions by test');
    const links = [...list.querySelectorAll<HTMLAnchorElement>('a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual([
      'East: No data',
      'North: 10 u',
      'South: 20 u',
    ]);
    expect(links[1].getAttribute('href')).toBe('/places/A');
    expect(links.map((a) => a.tabIndex)).toEqual([0, -1, -1]);
  });

  it('shows a tooltip on hover and outlines the place', async () => {
    const { el, fixture } = await render();
    el.querySelectorAll('path.place')[1].dispatchEvent(new Event('pointerenter'));
    await fixture.whenStable();
    expect(el.querySelector('.tip-name')?.textContent).toBe('North');
    expect(el.querySelector('.tip-value')?.textContent).toBe('10 u');
    expect(el.querySelector('path.active')).toBeTruthy();
    el.querySelectorAll('path.place')[1].dispatchEvent(new Event('pointerleave'));
    await fixture.whenStable();
    expect(el.querySelector('.tip')).toBeNull();
  });

  it('moves the focus along the list with the arrows and shows the focused place', async () => {
    const { el, fixture } = await render();
    const links = [...el.querySelectorAll<HTMLAnchorElement>('ul.list a')];
    links[0].focus();
    links[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await fixture.whenStable();
    expect(document.activeElement).toBe(links[1]);
    expect(links.map((a) => a.tabIndex)).toEqual([-1, 0, -1]);
    expect(el.querySelector('.tip')?.textContent).toContain('North');
  });

  it('opens the place on a click and says which', async () => {
    const { el, picks } = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    (el.querySelectorAll('path.place')[0] as SVGPathElement).dispatchEvent(new MouseEvent('click'));
    expect(picks).toEqual(['B']);
    expect(navigate).toHaveBeenCalledWith(['/places', 'B'], {
      queryParams: undefined,
      fragment: undefined,
    });
  });

  it('only reads the places when they are not links', async () => {
    const { el } = await render(false);
    expect(el.querySelectorAll('ul.list a')).toHaveLength(0);
    expect(el.querySelectorAll('ul.list [data-feature]')).toHaveLength(3);
  });

  it('shows the place another view points at with its value here, and tells the one under the pointer', async () => {
    const pointed = new PointedPlace();
    TestBed.configureTestingModule({ providers: [{ provide: PointedPlace, useValue: pointed }] });
    const { el, fixture } = await render();
    const table = {};
    pointed.point(table, 'A');
    await fixture.whenStable();
    expect(el.querySelector('.tip')?.textContent).toContain('10 u');
    pointed.point(table, null);
    const [first] = [...el.querySelectorAll('path.place')];
    first.dispatchEvent(new MouseEvent('pointerenter'));
    expect(pointed.id()).toBe('B');
    first.dispatchEvent(new MouseEvent('pointerleave'));
    await fixture.whenStable();
    expect(pointed.id()).toBeNull();
    expect(el.querySelector('.tip')).toBeNull();
  });
});
