import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { WrittenView } from '../../../../core/stores/country-content';
import { DatasetInfo } from '../../../../interfaces/catalog';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceArtifact } from '../../../../interfaces/place';
import { provideFakeData } from '../../../../testing/fake-data-source';
import { placeCatalog } from '../../../../testing/place-fixture';
import { PlaceChildhoodComponent } from './place-childhood.component';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};
const words =
  (texts: Record<string, string>) =>
  (key: string): string =>
    texts[key] ?? '';
const VIEW: WrittenView = {
  text: words({ break: 'Another grid.', grid: 'Not a thermometer.' }),
  figures: [
    {
      id: 'hot',
      refs: [{ datasetId: 'xx-climate', indicatorId: 'hot' }],
      label: 'Hot days',
      from: 5,
      to: 15,
      text: words({ perYear: 'hot days a year', what: 'It is hot.' }),
    },
    {
      id: 'frost',
      refs: [{ datasetId: 'xx-climate', indicatorId: 'frost' }],
      label: 'Frost days',
      op: 'before-break',
      number: 5,
      text: words({ perYear: 'frost days a year', leads: 'Hot days are rare.' }),
    },
  ],
};
const YEARS = Array.from({ length: 65 }, (_, i) => 1961 + i);
const FLAGS = YEARS.map((y) => (y === 2023 ? 'new' : null));
const DATASET = {
  id: 'xx-climate',
  sourceIds: [],
  flags: [{ code: 'new', label: 'another method', count: 1, seriesBreak: true }],
  indicators: [
    { id: 'hot', name: 'Hot', decimals: 1 },
    { id: 'frost', name: 'Frost', decimals: 1 },
  ],
} as unknown as DatasetInfo;

type Value = (year: number) => number | null;
async function render(hot: Value, view: WrittenView | undefined = VIEW) {
  TestBed.configureTestingModule({
    imports: [PlaceChildhoodComponent],
    providers: [provideRouter([]), ...provideFakeData(placeCatalog())],
  });
  vi.spyOn(TestBed.inject(ContentStore), 'view').mockReturnValue(view);
  vi.spyOn(TestBed.inject(CatalogStore), 'datasets').mockReturnValue([DATASET]);
  const fixture = TestBed.createComponent(PlaceChildhoodComponent);
  fixture.componentRef.setInput('place', NORTH);
  fixture.componentRef.setInput('file', {
    datasets: [
      {
        id: 'xx-climate',
        periods: YEARS.map(String),
        indicators: [
          { id: 'hot', values: YEARS.map(hot), flags: FLAGS },
          { id: 'frost', values: YEARS.map((y) => (y >= 2023 ? 80 : 100)), flags: FLAGS },
        ],
      },
    ],
  } as unknown as PlaceArtifact);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return {
    el,
    stable: () => fixture.whenStable(),
    text: () => (el.textContent ?? '').replace(/\s+/g, ' '),
  };
}

describe('PlaceChildhoodComponent (ADR-0104)', () => {
  it('says both averages with their years, and the other figure in one line', async () => {
    const { el, text } = await render((y) => (y >= 2015 ? 24.25 : 11.75));
    expect(el.querySelector('select')!.value).toBe('1985');
    expect(text()).toContain('When you were 5 to 15 (1990–2000): 11.8 hot days a year');
    expect(text()).toContain('In the last 11 years (2015–2025): 24.3 hot days a year');
    expect(text()).toContain('Frost days: 100.0 a year in 1990–2000, 100.0 a year in 2012–2022.');
    expect(text()).toContain('Years of birth from 1956 to 1999. The data starts in 1961,');
    expect(text()).toContain('Another grid.');
    expect(text()).toContain('Not a thermometer.');
    expect(el.querySelectorAll('rect')).toHaveLength(65);
    expect(el.querySelectorAll('rect.compared')).toHaveLength(22);
    expect(el.querySelectorAll('tbody tr')).toHaveLength(65);
    expect(el.querySelectorAll('tbody lx-value-flag')).toHaveLength(2);
  });

  it('keeps the birth year picked in the address only, and says when a figure would overlap', async () => {
    const { el, stable, text } = await render(() => 20);
    const select = el.querySelector('select')!;
    select.value = '1999';
    select.dispatchEvent(new Event('change'));
    await stable();
    expect(TestBed.inject(Router).url).toBe('/?childhood=1999');
    expect(text()).toContain('When you were 5 to 15 (2004–2014)');
    expect(text()).toContain('Frost days: no comparison for this year of birth');
  });

  it('starts with frost days, up to the change of method, where hot days are rare', async () => {
    const { el, text } = await render(() => 0.5);
    expect(text()).toContain('In the 11 years before 2023 (2012–2022): 100.0 frost days');
    expect(text()).toContain('Hot days are rare.');
    expect(text()).toContain('Hot days: 0.5 a year in 1990–2000, 0.5 a year in 2015–2025.');
    expect(el.querySelector<HTMLOptionElement>('option:last-child')!.value).toBe('1996');
  });

  it('gives no average when a year has no value', async () => {
    const { text } = await render((y) => (y === 1993 ? null : 20));
    expect(text()).toContain(
      '(1990–2000): Not every year has a value (missing: 1993), so no average is shown.',
    );
  });

  it('is empty where the country does not fill the view', async () => {
    const { el } = await render(() => 20, { text: () => '', figures: [] });
    expect(el.querySelector('section')).toBeNull();
  });
});
