import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ItemsArtifact } from '../../interfaces/items';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
  testOverlay,
} from '../../testing/fake-data-source';
import { withSameNames } from '../../testing/same-names';
import { CountLayers } from '../map/count-layers';
import { ItemsListComponent } from './items-list.component';
import { selectItems } from './items-select';

const FILE: Pick<ItemsArtifact, 'entries'> = {
  entries: [
    {
      indicator: 'population',
      place: 'XX1',
      period: '2024',
      items: [
        { name: 'Hall A', fields: { kind: 'Museum', website: 'https://a.example' }, ref: '1' },
        { url: 'https://www.openstreetmap.org/node/2' },
      ],
    },
    { indicator: 'population', place: 'XX2', period: '2024', items: [{ name: 'Hall B' }] },
    {
      indicator: 'population',
      place: 'XX1',
      period: '2023',
      items: [
        { fields: { magnitude: '4.2', date: '1977-03-04T19:21:54Z', depthKm: '94' } },
        { fields: { kind: 'Farmacie', address: 'Strada 1' } },
      ],
    },
  ],
};

async function render(
  places: readonly string[],
  period: string,
  source?: FakeDataSource,
  onMap: CountLayers | null = null,
) {
  TestBed.configureTestingModule({
    imports: [ItemsListComponent],
    providers: [
      ...provideFakeData(testCatalog([testDataset()])),
      ...(source ? [{ provide: LocatrixDataSource, useValue: source }] : []),
      provideRouter([{ path: '**', children: [] }]),
    ],
  });
  const fixture = TestBed.createComponent(ItemsListComponent);
  fixture.componentRef.setInput(
    'selection',
    selectItems(FILE, 'population', period, new Set(places)),
  );
  fixture.componentRef.setInput('datasetId', 'xx-population');
  fixture.componentRef.setInput('indicatorId', 'population');
  fixture.componentRef.setInput('period', period);
  fixture.componentRef.setInput('onMap', onMap);
  fixture.componentInstance.followed.subscribe(followed);
  await fixture.whenStable();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

const followed = vi.fn();

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('ItemsListComponent', () => {
  it('lists the records of a place with their fields, ids and links', async () => {
    const el = await render(['XX1'], '2024');
    const items = [...el.querySelectorAll('[data-testid="items-item"]')];
    expect(items.map((i) => text(i.querySelector('.name')))).toEqual([
      'Hall A',
      'No name published',
    ]);
    expect(text(items[0].querySelector('dl'))).toContain('Type');
    expect(items[0].querySelector('dd a')?.getAttribute('href')).toBe('https://a.example/');
    expect(text(items[0].querySelector('.refs'))).toContain('Source id 1');
    expect(items[1].querySelector('.refs a')?.getAttribute('href')).toBe(
      'https://www.openstreetmap.org/node/2',
    );
    expect(el.querySelector('lx-source-chip')).not.toBeNull();
    // One place: no place headings.
    expect(el.querySelector('.group h4')).toBeNull();
  });

  it('titles a record without a name by its fields, as a description, and does not repeat them', async () => {
    const el = await render(['XX1'], '2023');
    const items = [...el.querySelectorAll('[data-testid="items-item"]')];
    expect(items.map((i) => text(i.querySelector('.name .described')))).toEqual([
      'Magnitude 4.2, 4 Mar 1977, 19:21 UTC',
      'Farmacie',
    ]);
    expect(el.querySelector('.name .strong')).toBeNull();
    expect([...items[0].querySelectorAll('dt')].map(text)).toEqual(['Depth (km)']);
    expect([...items[1].querySelectorAll('dt')].map(text)).toEqual(['Address']);
  });

  it('gathers a higher level’s records from every place inside it, by place', async () => {
    const el = await render(['XX', 'XX1', 'XX2'], '2024');
    expect([...el.querySelectorAll('.group h4 a')].map(text)).toEqual(['North', 'South']);
    expect(el.querySelectorAll('[data-testid="items-item"]').length).toBe(3);
  });

  it('leads each record with a source id to its point on the map, and says when a link is followed', async () => {
    const layers = [testOverlay({ id: 'halls' })];
    const el = await render(['XX', 'XX1', 'XX2'], '2024', undefined, {
      layers,
      kind: null,
      partial: '',
    });
    const links = [...el.querySelectorAll<HTMLAnchorElement>('[data-testid="items-map"]')];
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual(['On the map: Hall A']);
    expect(decodeURIComponent(links[0].getAttribute('href')!)).toBe(
      '/gods-eye?overlays=halls&feature=halls/1&place=XX1',
    );
    followed.mockClear();
    links[0].click();
    el.querySelector<HTMLAnchorElement>('.group h4 a')!.click();
    expect(followed).toHaveBeenCalledTimes(2);
  });

  it('gives no record a map link when no layer shows them, or some are not on it', async () => {
    const none = await render(['XX1'], '2024');
    expect(none.querySelector('[data-testid="items-map"]')).toBeNull();
    TestBed.resetTestingModule();
    const some = await render(['XX1'], '2024', undefined, {
      layers: [testOverlay()],
      kind: null,
      partial: 'Some have no position.',
    });
    expect(some.querySelector('[data-testid="items-map"]')).toBeNull();
  });

  it('gives places of the same name their parent, only when the list holds both', async () => {
    const source = withSameNames(new FakeDataSource(testCatalog([testDataset()])));
    const el = await render(['XX', 'XX1', 'XX2'], '2024', source);
    expect([...el.querySelectorAll('.group h4 a')].map(text)).toEqual(['Alba, East', 'Alba, West']);
  });
});
