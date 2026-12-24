import { PointedPlace } from '../../../shared/pointed-place/pointed-place.service';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideFakeData } from '../../../testing/fake-data-source';
import { GeoValueRow } from '../../../shared/ui/geo-value-table/geo-value-table.component';
import { ExploreTopBottomComponent } from './explore-top-bottom.component';
import { ranksOf } from './top-bottom';

function rows(values: readonly number[]): GeoValueRow[] {
  const order = [...values.keys()].sort((a, b) => values[b] - values[a]);
  return values.map((value, i) => ({
    id: `XX${i}`,
    name: `Place ${i}`,
    value,
    rank: order.indexOf(i) + 1,
  }));
}

async function render(values: readonly number[]) {
  TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] });
  const fixture = TestBed.createComponent(ExploreTopBottomComponent);
  fixture.componentRef.setInput('rows', rows(values));
  fixture.componentRef.setInput('period', '2020');
  fixture.componentRef.setInput('format', (v: number) => `${v} people`);
  fixture.componentRef.setInput('color', (v: number) => (v > 1 ? 'rgb(1, 2, 3)' : 'rgb(4, 5, 6)'));
  fixture.componentRef.setInput('placesNoun', 'counties');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, text: () => el.textContent?.replace(/\s+/g, ' ') ?? '' };
}

describe('ExploreTopBottomComponent', () => {
  it('lists the top five and bottom five places as links to their pages, with values', async () => {
    const { el, text } = await render([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const lists = el.querySelectorAll('ol');
    expect(lists.length).toBe(2);
    expect(lists[0].querySelectorAll('li').length).toBe(5);
    expect(lists[1].querySelectorAll('li').length).toBe(5);
    const first = lists[0].querySelector('a')!;
    expect(first.textContent?.trim()).toBe('Place 11');
    expect(first.getAttribute('href')).toBe('/places/XX11');
    expect(text()).toContain('12 counties ranked, 2020');
    const fills = [...el.querySelectorAll<HTMLElement>('.fill')].map((f) => f.style.background);
    expect(fills[0]).toBe('rgb(1, 2, 3)'); // the map's colour of its value, never the no-data grey
    expect(fills[fills.length - 1]).toBe('rgb(4, 5, 6)');
    expect(text()).toContain('Highest');
    expect(text()).toContain('12 people');
  });

  it('says how many ranks each place moved once another period is shown', async () => {
    const { fixture, el, text } = await render([1, 2, 3]);
    expect(el.querySelector('.move')).toBeNull();
    const ranks = ranksOf(rows([1, 2, 3]));
    fixture.componentRef.setInput('rows', rows([3, 2, 1]));
    fixture.componentRef.setInput('period', '2021');
    fixture.componentRef.setInput('moves', { period: '2020', ranks, breaks: [] });
    await fixture.whenStable();
    expect(text()).toContain('Up 2 since 2020');
    expect(text()).toContain('Down 2 since 2020');
    expect(text()).toContain('Same rank as in 2020');
    expect(text()).toContain('arrows show ranks moved since 2020');
  });

  it('shows no moves across a change of method, and says why', async () => {
    const { fixture, el, text } = await render([3, 2, 1]);
    const flag = { code: 'b', label: 'break in time series', seriesBreak: true };
    fixture.componentRef.setInput('period', '2021');
    fixture.componentRef.setInput('moves', {
      period: '2020',
      ranks: ranksOf(rows([1, 2, 3])),
      breaks: [{ period: '2021', flag }],
    });
    await fixture.whenStable();
    expect(el.querySelector('.move')).toBeNull();
    expect(text()).toContain('ranks moved since 2020 are not shown: the method changed in 2021');
    expect(text()).not.toContain('arrows');
  });

  it('shows nothing when fewer than two places are ranked', async () => {
    const { el } = await render([5]);
    expect(el.querySelector('section')).toBeNull();
  });

  it('points at the place of a bar, and lights the bar of the place the map points at (ADR-0123)', async () => {
    const pointed = new PointedPlace();
    TestBed.configureTestingModule({ providers: [{ provide: PointedPlace, useValue: pointed }] });
    const { fixture, el } = await render([1, 2, 3]);
    pointed.point({}, 'XX2');
    await fixture.whenStable();
    const bar = (id: string) => el.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
    expect(bar('XX2').classList).toContain('lx-pointed');
    bar('XX0').dispatchEvent(new MouseEvent('mouseenter'));
    expect(pointed.id()).toBe('XX0');
    bar('XX0').dispatchEvent(new MouseEvent('mouseleave'));
    expect(pointed.id()).toBeNull();
  });
});
