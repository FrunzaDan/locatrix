import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { provideFakeData } from '../../testing/fake-data-source';
import { FlaggedDataSource } from '../../testing/flagged-data';
import { IndicatorLevels } from '../../testing/indicator-levels';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { EmbedMapComponent } from './embed-map.component';

async function open(url: string, source: LocatrixDataSource = new FlaggedDataSource()) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter(
        [{ path: 'embed/map', component: EmbedMapComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, EmbedMapComponent);
  await harness.fixture.whenStable();
  harness.detectChanges();
  await harness.fixture.whenStable();
  harness.detectChanges();
  return {
    el: harness.routeNativeElement as HTMLElement,
    map: () =>
      harness.fixture.debugElement.query(By.directive(ChoroplethMapComponent))
        .componentInstance as ChoroplethMapComponent,
  };
}

const QUERY = 'dataset=xx-population&indicator=population';

describe('EmbedMapComponent', () => {
  it('shows the map, its credits and no other chrome', async () => {
    const { el, map } = await open(`/embed/map?${QUERY}&level=nuts3&period=2024`);
    expect(map().values().size).toBeGreaterThan(0);
    expect(el.querySelector('lx-source-attribution')?.textContent).toContain('Test office');
    expect(el.querySelector('lx-data-disclaimer')?.textContent).toContain('Not affiliated');
    // Nothing to navigate to inside the frame: the only link is the one to the app, and no form control.
    expect(el.querySelector('button, input, select, nav')).toBeNull();
    expect(el.querySelector('.notice')).toBeNull();
  });

  it('links to Explore with the same query, as an absolute address in a new tab', async () => {
    const { el } = await open(`/embed/map?${QUERY}&level=nuts3&period=2024`);
    const link = el.querySelector<HTMLAnchorElement>('a.view-link')!;
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
    const url = new URL(link.href);
    expect(url.origin).toBe(new URL(document.baseURI).origin);
    expect(url.pathname.endsWith('/explore')).toBe(true);
    expect(url.searchParams.get('dataset')).toBe('xx-population');
    expect(url.searchParams.get('indicator')).toBe('population');
    expect(url.searchParams.get('level')).toBe('nuts3');
    expect(url.searchParams.get('period')).toBe('2024');
    expect(url.searchParams.has('values')).toBe(false);
  });

  it('falls back like Explore and says so briefly', async () => {
    const { el } = await open('/embed/map?dataset=nope&indicator=nothing&level=zzz&period=1999');
    const notice = el.querySelector('.notice')?.textContent ?? '';
    expect(notice).toContain('nope/nothing');
    expect(notice).toContain('zzz');
    expect(notice).toContain('1999');
    expect(el.querySelector<HTMLAnchorElement>('a.view-link')!.href).toContain(
      'dataset=xx-population',
    );
  });

  it('says a values setting that is not offered', async () => {
    const { el } = await open(`/embed/map?${QUERY}&values=bogus`);
    expect(el.querySelector('.notice')?.textContent).toContain('values=bogus');
  });

  it('opens an indicator where it has values, fetching only those boundaries', async () => {
    const source = new IndicatorLevels();
    const { el, map } = await open('/embed/map?dataset=xx-mixed&indicator=regional', source);
    expect([...map().values().keys()]).toEqual(['A1', 'A2']);
    expect(source.boundariesAsked).toEqual(['nuts2']);
    expect(el.querySelector('.notice')).toBeNull();
  });

  it('maps a dataset published by the finest level only', async () => {
    const { el, map } = await open(
      '/embed/map?dataset=xx-parish&indicator=mayor',
      new IndicatorLevels(),
    );
    expect([...map().values().keys()]).toEqual(['X_1', 'X_2', 'X_3']);
    expect(el.querySelector('.notice')).toBeNull();
  });

  it('keeps an empty level the address asks for and says where there are values', async () => {
    const { el, map } = await open(
      '/embed/map?dataset=xx-mixed&indicator=regional&level=nuts3&period=2024',
      new IndicatorLevels(),
    );
    expect(map().values().size).toBe(0);
    expect(el.querySelector('.notice')?.textContent?.trim()).toBe(
      'Regional share has no values by province; it has values by area.',
    );
  });
});
