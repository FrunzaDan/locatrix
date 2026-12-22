import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { FakeDataSource, provideFakeData } from '../../../testing/fake-data-source';
import { placeCatalog, testPlaceFile } from '../../../testing/place-fixture';
import { PlaceViewContext } from '../place-row-view';
import { placeSections } from '../place-sections';
import { SectionView } from '../place-page.views';
import { VersusTarget } from './versus';
import { sectionViews } from './versus-sections';
import { VersusPanelComponent } from './versus-panel.component';
import { withSameNames } from '../../../testing/same-names';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};
const SOUTH: GeoEntity = { ...NORTH, id: 'XX2', name: 'South' };

/** The fake data, counting the place files asked for. */
class CountingSource extends FakeDataSource {
  readonly asked: string[] = [];

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    this.asked.push(placeId);
    return super.place(countryCode, level, placeId);
  }
}

/** North's sections, as the page builds them. */
function northSections(): SectionView[] {
  const catalog = TestBed.inject(CatalogStore);
  const file = testPlaceFile('XX1')!;
  const ctx: PlaceViewContext = {
    catalog,
    entity: signal(NORTH),
    level: signal<GeoLevel>('nuts3'),
    levelNoun: signal('regions'),
    place: signal(file),
    isCountry: signal(false),
    countryName: computed(() => 'Testland'),
  };
  return sectionViews(
    catalog,
    ctx,
    placeSections({
      file,
      level: 'nuts3',
      datasets: catalog.datasets(),
      categories: catalog.catalog()?.categories ?? [],
    }),
  );
}

async function render(
  target: VersusTarget,
  active = true,
  prepare: (source: CountingSource) => CountingSource = (source) => source,
): Promise<{
  el: HTMLElement;
  fixture: ComponentFixture<VersusPanelComponent>;
  source: CountingSource;
}> {
  const catalog = placeCatalog();
  const source = prepare(new CountingSource(catalog));
  TestBed.configureTestingModule({
    imports: [VersusPanelComponent],
    providers: [
      ...provideFakeData(catalog),
      provideRouter([]),
      { provide: LocatrixDataSource, useValue: source },
    ],
  });
  // The stores load the catalog and the geography first.
  TestBed.inject(GeographyStore);
  const fixture = TestBed.createComponent(VersusPanelComponent);
  fixture.componentRef.setInput('place', NORTH);
  fixture.componentRef.setInput('target', target);
  fixture.componentRef.setInput('sections', []);
  fixture.componentRef.setInput('active', active);
  await fixture.whenStable();
  fixture.componentRef.setInput('sections', northSections());
  await fixture.whenStable();
  return { el: fixture.nativeElement as HTMLElement, fixture, source };
}

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('VersusPanelComponent', () => {
  it('shows both places, a swap, Analytics, the fingerprints and the key values in words', async () => {
    const { el } = await render({ kind: 'ok', other: SOUTH });
    const names = [...el.querySelectorAll('.place .name')];
    expect(names.map(text)).toEqual(['North', 'South']);
    expect(names.map((a) => a.getAttribute('href'))).toEqual(['/places/XX1', '/places/XX2']);
    expect(text(el.querySelector('.place.b .meta'))).toContain('Testland');
    expect(el.querySelector('[data-testid="versus-swap"]')?.getAttribute('href')).toBe(
      '/places/XX2?tab=versus&vs=XX1',
    );
    const analytics = el.querySelector('[data-testid="versus-analytics"]')?.getAttribute('href');
    expect(analytics).toContain('places=XX1,XX2');
    expect(el.querySelector('[data-testid="versus-close"]')?.getAttribute('href')).toBe('/');

    // Population: same period, no better side: only "higher". South (200) is higher than North (100).
    const population = el.querySelector('[data-pair="xx-population/population"]')!;
    expect(text(population)).toContain('100');
    expect(text(population)).toContain('200');
    expect(text(population.querySelector('.words'))).toBe('South is higher.');
    expect(population.querySelectorAll('.track .mark')).toHaveLength(2);
    // Income: only North publishes it.
    const income = el.querySelector('[data-pair="xx-income/income"]')!;
    expect(text(income.querySelector('.words'))).toBe('Only North has a value.');
    expect(text(income.querySelector('.side.b'))).toContain('No value published');
    // No computed difference anywhere: the only numbers are the published ones.
    expect(text(el)).not.toContain('100 more');
    expect(el.querySelectorAll('lx-source-chip').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('lx-versus-fingerprint .fp-row').length).toBeGreaterThan(0);
    // A mark opens its value on the dataset's page and, under the pointer, names the place and its value.
    const mark = el.querySelector<HTMLAnchorElement>('lx-versus-fingerprint .fp-dot.a')!;
    expect(mark.getAttribute('href')).toMatch(/^\/datasets\/xx-/);
    mark.dispatchEvent(new MouseEvent('mouseenter'));
    await new Promise((r) => setTimeout(r));
    const card = el.querySelector('lx-versus-fingerprint .fp-card');
    expect(text(card?.querySelector('.place'))).toContain('North:');
    expect(text(card?.querySelector('.lx-hc-hint'))).toBe('Click to open this value');
    mark.dispatchEvent(new MouseEvent('mouseleave'));
    await new Promise((r) => setTimeout(r));
    expect(el.querySelector('lx-versus-fingerprint .fp-card')).toBeNull();
  });

  it('tells two places of the same name apart in the words under the values', async () => {
    const { el } = await render({ kind: 'ok', other: SOUTH }, true, withSameNames);
    const words = el.querySelector('[data-pair="xx-population/population"] .words');
    expect(text(words)).toBe('Alba, West is higher.');
    const swap = el.querySelector('[data-testid="versus-swap"]');
    expect(swap?.getAttribute('aria-label')).toContain('Alba, West');
    expect(swap?.getAttribute('aria-label')).toContain('Alba, East');
  });

  it('loads the other place’s file only once the tab is shown', async () => {
    const { fixture, source } = await render({ kind: 'ok', other: SOUTH }, false);
    expect(source.asked).not.toContain('XX2');
    fixture.componentRef.setInput('active', true);
    await fixture.whenStable();
    expect(source.asked).toContain('XX2');
  });

  it('refuses another level with a note and offers places of the same level', async () => {
    const country: GeoEntity = {
      id: 'XX',
      countryCode: 'XX',
      name: 'Testland',
      level: 'country',
    };
    const { el, fixture } = await render({ kind: 'level', other: country });
    expect(text(el.querySelector('[data-testid="versus-refused"]'))).toContain(
      'only places of the same level',
    );
    expect(el.querySelector('.place')).toBeNull();
    const field = el.querySelector<HTMLInputElement>('[data-testid="versus-picker"]')!;
    field.value = 'sou';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    const results = [...el.querySelectorAll('.results a')];
    expect(results.map(text)).toEqual(['South, Testland']);
    expect(results[0].getAttribute('href')).toBe('/?tab=versus&vs=XX2');
  });

  it('says when the address names no known place or the place itself', async () => {
    const unknown = await render({ kind: 'unknown', id: 'nope' });
    expect(text(unknown.el.querySelector('[data-testid="versus-refused"]'))).toContain('“nope”');
    TestBed.resetTestingModule();
    const self = await render({ kind: 'self' });
    expect(text(self.el.querySelector('[data-testid="versus-refused"]'))).toContain(
      'this place itself',
    );
  });
});
