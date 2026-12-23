import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { GeoEntity } from '../../../../interfaces/geography';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
  withContent,
} from '../../../../testing/fake-data-source';
import { AGES, BIRTHS, TEST_VIEW, testFile, TestPlace } from './generations-fixture';
import { PlaceGenerationsComponent } from './place-generations.component';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};

async function render(place: TestPlace) {
  const catalog = testCatalog([
    { ...testDataset(), id: AGES },
    { ...testDataset(), id: BIRTHS },
  ]);
  const source = withContent(new FakeDataSource(catalog), { views: [TEST_VIEW] });
  TestBed.configureTestingModule({
    imports: [PlaceGenerationsComponent],
    providers: [
      ...provideFakeData(catalog),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(PlaceGenerationsComponent);
  fixture.componentRef.setInput('place', NORTH);
  fixture.componentRef.setInput('file', testFile(place));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return {
    el,
    stable: () => fixture.whenStable(),
    text: (id: string) =>
      (el.querySelector(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  };
}

/** 236 at 10–14 in 2011 and 196 at 25–29 in 2026. */
const count = (age: number, year: number) =>
  age === 10 && year === 2011 ? 236 : age === 25 && year === 2026 ? 196 : 150;
const births = [40, 30, 36, 38, 28, 25, 30, 28, 15, 21, 24];

describe('PlaceGenerationsComponent (ADR-0104)', () => {
  it('follows the generation picked and keeps it in the address only', async () => {
    const { el, text, stable } = await render({ count, births });
    const select = el.querySelector('select')!;
    expect(select.value).toBe('1991-1995');
    select.value = '1996-2000';
    select.dispatchEvent(new Event('change'));
    await stable();
    expect(TestBed.inject(Router).url).toBe('/?born=1996-2000');
    expect(text('place-generations-answer')).toBe(
      'In 2011, 236 children aged 10 to 14 were registered here. In 2026, 196 people aged 25 to 29 are. That is 40 fewer.',
    );
    expect(el.querySelectorAll('.dot')).toHaveLength(6);
    expect(JSON.stringify({ ...localStorage })).not.toContain('1996');
  });

  it('shows small numbers without comparing them', async () => {
    const { el, text } = await render({ count: () => 7, births: [1, 0, 2, 0, 1, 0, 3] });
    expect(text('place-generations-answer')).toContain('too few to compare');
    expect(el.querySelector('.count')?.textContent).toBe('7');
    expect(text('place-generations-births-answer')).toBe(
      'Children born in 2016: 0. They turn 6 in 2022.',
    );
    expect(el.textContent).toContain('Numbers below 20 can change a lot');
  });

  it('draws every age beside the earlier year chosen, and says the sums', async () => {
    const { el, text, stable } = await render({
      count: (_, y) => (y < 2005 ? 60 : y < 2020 ? 80 : 100),
      births,
    });
    expect(text('place-generations-sums')).toBe(
      'Children up to 14: 180 in 1992, 300 in 2026. People aged 65 and over: 300 in 1992, 500 in 2026.',
    );
    [...el.querySelectorAll<HTMLButtonElement>('.picks button')].at(-1)!.click();
    await stable();
    expect(text('place-generations-sums')).toContain('Children up to 14: 240 in 2011');
    expect(el.querySelectorAll('[data-testid="place-generations-ages"] tbody tr')).toHaveLength(18);
    expect(el.querySelector('.picked th')?.textContent).toBe('30–34');
  });

  it('says why years are left out, and shows the country’s words', async () => {
    const { el } = await render({ count: (_, y) => (y < 2005 ? 100 : 40), births });
    expect(el.textContent).toContain('The years before 2005 are left out.');
    expect(el.textContent).toContain('went from 1,800 to 720');
    expect(el.textContent).toContain('The office counts addresses on paper.');
    expect(el.textContent).toContain('School starts in autumn.');
  });
});
