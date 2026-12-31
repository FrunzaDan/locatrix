import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { map, Observable } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { MY_PLACES_STORAGE, MyPlacesService } from '../../core/stores/my-places.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { FakeDataSource, provideFakeData } from '../../testing/fake-data-source';
import { TwoLevelDataSource } from '../../testing/gods-eye-page';
import { withSameNames } from '../../testing/same-names';
import { placeCatalog } from '../../testing/place-fixture';
import { PeersSource } from '../../testing/test-peers';
import { ComparePageComponent } from './compare-page.component';

/** Testland's regions and municipalities, both with place files, so both can be compared. */
class ComparableLevels extends TwoLevelDataSource {
  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((c) => ({
        ...c,
        countries: c.countries.map((country) => ({
          ...country,
          places: { path: 'places/XX', levels: ['country', 'nuts3', 'lau'] as const },
        })),
      })),
    );
  }
}

async function render(
  places: string,
  source = new FakeDataSource(placeCatalog()),
  pins: readonly string[] = [],
) {
  TestBed.configureTestingModule({
    imports: [ComparePageComponent],
    providers: [
      ...provideFakeData(placeCatalog()),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
      { provide: MY_PLACES_STORAGE, useValue: null },
    ],
  });
  pins.forEach((id) => TestBed.inject(MyPlacesService).pin(id, '2026-01-01'));
  TestBed.inject(GeographyStore);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ComparePageComponent);
  fixture.componentRef.setInput('places', places);
  await fixture.whenStable();
  await fixture.whenStable();
  return { el: fixture.nativeElement as HTMLElement, navigate, fixture };
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('ComparePageComponent', () => {
  it('shows the places of the address side by side, with their values by category', async () => {
    const { el } = await render('XX1,XX2');
    expect([...el.querySelectorAll('.place .name')].map(text)).toEqual(['North', 'South']);
    // Catalog order: Economy before Demographics; only the first is open.
    const names = [...el.querySelectorAll('.category .cat-name')].map(text);
    expect(names.slice(0, 2)).toEqual(['Economy', 'Demographics']);
    const heads = [...el.querySelectorAll('.category .cat-head button')];
    expect(heads.map((h) => h.getAttribute('aria-expanded'))).toEqual(
      heads.map((_, i) => (i === 0 ? 'true' : 'false')),
    );
    const row = el.querySelector('.category tbody tr');
    expect(text(row?.querySelector('th'))).toContain('Income per person');
    expect(row?.querySelectorAll('td').length).toBe(2);
    expect(el.querySelector('[data-testid="place-picker"]')).not.toBeNull();
  });

  it('tells two places of the same name apart in the table heads and the buttons', async () => {
    const { el } = await render('XX1,XX2', withSameNames(new FakeDataSource(placeCatalog())));
    // The head has the parent beside the name; a column and a button have only the name.
    expect([...el.querySelectorAll('.place .name')].map(text)).toEqual(['Alba', 'Alba']);
    expect([...el.querySelectorAll('.place .meta a')].map(text)).toEqual(['East', 'West']);
    const heads = [...el.querySelectorAll('.category thead th')].slice(1, 3).map(text);
    expect(heads).toEqual(['A Alba, East', 'B Alba, West']);
    const buttons = [...el.querySelectorAll('.place .remove')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      expect.stringContaining('Alba, East'),
      expect.stringContaining('Alba, West'),
    ]);
  });

  it('leaves out the country with a notice and rewrites the address', async () => {
    const { el, navigate } = await render('XX1,XX');
    expect([...el.querySelectorAll('.place .name')].map(text)).toEqual(['North']);
    expect(text(el.querySelector('lx-link-notice'))).toContain('Testland');
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { places: 'XX1' }, replaceUrl: true }),
    );
  });

  it('has room for the maps of two places or more, loaded only when they are scrolled to', async () => {
    const two = await render('XX1,XX2');
    expect(text(two.el.querySelector('#compare-maps-title'))).toBe('On the map');
    expect(two.el.querySelector('[data-testid="compare-maps-room"]')).not.toBeNull();
    expect(two.el.querySelector('lx-compare-maps')).toBeNull();
    TestBed.resetTestingModule();
    const one = await render('XX1');
    expect(one.el.querySelector('#compare-maps-title')).toBeNull();
  });

  it('drops the maps’ level and period from the address when places of another level are chosen', async () => {
    const { el, navigate, fixture } = await render('XX1', new ComparableLevels());
    const page = fixture.componentInstance as unknown as { add: (id: string) => void };
    const query = () => navigate.mock.lastCall?.[1]?.queryParams;
    fixture.componentRef.setInput('map', 'xx-population/population');
    fixture.componentRef.setInput('mlevel', 'nuts3');
    fixture.componentRef.setInput('mperiod', '2024');
    el.querySelector<HTMLButtonElement>('.place .remove')!.click();
    expect(query()).toEqual({ places: null });
    fixture.componentRef.setInput('places', undefined);
    await fixture.whenStable();
    page.add('XX2');
    expect(query()).toEqual({ places: 'XX2' });
    page.add('XX_11');
    expect(query()).toMatchObject({ places: 'XX_11', mlevel: null, mperiod: null });
  });

  it('asks for places when none is chosen', async () => {
    const { el } = await render('');
    expect(el.querySelectorAll('.place').length).toBe(0);
    expect(text(el.querySelector('.hint'))).toContain('Pick up to 3 places');
  });

  const pairs = (el: Element) => el.querySelector('[data-testid="compare-start"]');

  it('starts with the reader’s pinned places of one level, and goes once places are chosen', async () => {
    // The country is pinned too: it is no place of the page.
    const { el, fixture } = await render('', undefined, ['XX', 'XX2', 'XX1']);
    expect(text(pairs(el))).toContain('From the places you pinned.');
    const links = [...pairs(el)!.querySelectorAll('li a')];
    expect(links.map(text)).toEqual(['South and North']);
    expect(decodeURIComponent(links[0].getAttribute('href')!)).toBe('/compare?places=XX2,XX1');
    expect(el.querySelector('lx-copy-link')).toBeNull();
    fixture.componentRef.setInput('places', 'XX2,XX1');
    await fixture.whenStable();
    expect(pairs(el)).toBeNull();
    expect(el.querySelector('lx-copy-link')).not.toBeNull();
  });

  it('starts with the two highest of a featured figure where fewer are pinned, with its period and source', async () => {
    const { el } = await render('', undefined, ['XX1']);
    const card = pairs(el);
    expect([...card!.querySelectorAll('li')].map(text)).toEqual([
      expect.stringMatching(/^South and North ?Population, 2024$/),
    ]);
    expect(card!.querySelector('lx-source-chip')).not.toBeNull();
  });

  it('keeps the notice when it cleans the address, until the places change', async () => {
    const { el, fixture } = await render('XX1,XX');
    // The page's own rewrite of the address comes back as its input.
    fixture.componentRef.setInput('places', 'XX1');
    await fixture.whenStable();
    expect(text(el.querySelector('lx-link-notice'))).toContain('Testland');
    fixture.componentRef.setInput('places', 'XX1,XX2');
    await fixture.whenStable();
    expect(text(el.querySelector('lx-link-notice'))).toBe('');
  });

  it('opens and closes categories under a filter, and leaves those of the unfiltered page alone', async () => {
    const { el, fixture } = await render('XX1,XX2');
    const heads = () => [...el.querySelectorAll<HTMLButtonElement>('.cat-head button')];
    const open = () => heads().map((h) => h.getAttribute('aria-expanded'));
    const before = open();
    const type = async (value: string) => {
      const field = el.querySelector<HTMLInputElement>('[data-testid="compare-filter"]')!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    await type('income');
    expect(open()).toEqual(['true']);
    heads()[0].click();
    await fixture.whenStable();
    expect(open()).toEqual(['false']);
    await type('incom');
    expect(open()).toEqual(['true']);
    [...el.querySelectorAll<HTMLButtonElement>('.tools button')]
      .find((b) => text(b) === 'Close all')!
      .click();
    await fixture.whenStable();
    expect(open()).toEqual(['false']);
    await type('');
    expect(open()).toEqual(before);
  });

  it('counts one row in the singular', async () => {
    const { fixture } = await render('XX1,XX2');
    const page = fixture.componentInstance as unknown as {
      bestSummary: (best: readonly number[], compared: number) => string;
    };
    expect(page.bestSummary([1, 0], 1)).toBe('Best rank in 1 row: A 1 · B 0');
    expect(page.bestSummary([2, 1], 3)).toBe('Best rank in 3 rows: A 2 · B 1');
  });

  it('keeps the focus on the page when the button pressed goes away with its place', async () => {
    const { el, fixture } = await render('XX1,XX2');
    document.body.appendChild(el);
    const press = async (places: string | undefined) => {
      const button = el.querySelector<HTMLButtonElement>('.place .remove')!;
      button.focus();
      button.click();
      fixture.componentRef.setInput('places', places);
      await fixture.whenStable();
    };
    await press('XX2');
    expect(document.activeElement).toBe(el.querySelector('[data-place="XX2"] .remove'));
    await press(undefined);
    expect(document.activeElement).toBe(el.querySelector('[data-testid="place-picker"]'));
    el.remove();
  });

  it('opens a place beside the places like it, where the country has such places', async () => {
    const { el, navigate } = await render('', new PeersSource());
    const picker = el.querySelector<HTMLInputElement>('[data-testid="compare-similar-picker"]')!;
    picker.value = 'Town 7';
    picker.dispatchEvent(new Event('input'));
    await vi.waitFor(() =>
      expect(el.querySelector('lx-compare-similar .results button')).not.toBeNull(),
    );
    el.querySelector<HTMLButtonElement>('lx-compare-similar .results button')!.click();
    expect(navigate).toHaveBeenLastCalledWith(['/places', 'T07'], {
      queryParams: { tab: 'similar' },
    });
  });

  it('has no such field without them', async () => {
    const { el } = await render('');
    expect(el.querySelector('[data-testid="compare-similar-picker"]')).toBeNull();
  });
});
