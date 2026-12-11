import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { provideFakeData } from '../../testing/fake-data-source';
import { placeCatalog } from '../../testing/place-fixture';
import { ComparePageComponent } from './compare-page.component';

async function render(places: string) {
  TestBed.configureTestingModule({
    imports: [ComparePageComponent],
    providers: [...provideFakeData(placeCatalog()), provideRouter([])],
  });
  TestBed.inject(GeographyStore);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ComparePageComponent);
  fixture.componentRef.setInput('places', places);
  await fixture.whenStable();
  await fixture.whenStable();
  return { el: fixture.nativeElement as HTMLElement, navigate };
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
    expect(el.querySelector('[data-testid="compare-picker"]')).not.toBeNull();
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

  it('asks for places when none is chosen', async () => {
    const { el } = await render('');
    expect(el.querySelectorAll('.place').length).toBe(0);
    expect(text(el.querySelector('.hint'))).toContain('Pick up to 3 places');
  });
});
