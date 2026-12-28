import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { provideFakeData } from '../../testing/fake-data-source';
import { BrokenSeries } from '../../testing/broken-series';
import { FlaggedDataSource } from '../../testing/flagged-data';
import { IndicatorLevels } from '../../testing/indicator-levels';
import {
  ChoroplethMapComponent,
  isTiled,
  MapTileBoundaries,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { SmallGroupAtStart } from '../../testing/small-group-data';
import { TiledMunicipalities } from '../../testing/tiled-municipalities';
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
  const stable = async () => {
    for (let i = 0; i < 3; i++) {
      harness.detectChanges();
      await harness.fixture.whenStable();
    }
  };
  return {
    stable,
    go: async (to: string) => {
      await harness.navigateByUrl(to, EmbedMapComponent);
      await stable();
    },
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

  it('points to no table when the map cannot start: the frame has none', async () => {
    const { el } = await open(`/embed/map?${QUERY}`); // no WebGL2 here
    expect(el.querySelector('.unavailable')?.textContent).toContain('cannot be displayed');
    expect(el.querySelector('.unavailable')?.textContent).not.toContain('The table below');
  });

  it('ranks no change that starts at a small group, as Explore', async () => {
    const { map } = await open(
      `/embed/map?${QUERY}&level=nuts3&period=2024&values=change&from=2022`,
      new SmallGroupAtStart(),
    );
    expect(map().values().size).toBe(2);
    expect([...(map().scale().smallGroups ?? [])]).toEqual(['XX1']);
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

  it('selects a place from the map or its keys, in the frame and in its link, and clears it', async () => {
    const { el, map, stable } = await open(`/embed/map?${QUERY}&level=nuts3&period=2024`);
    const link = () => new URL(el.querySelector<HTMLAnchorElement>('a.view-link')!.href);
    map().entitySelected.emit('XX1');
    await stable();
    expect(map().selectedId()).toBe('XX1');
    expect(link().searchParams.get('place')).toBe('XX1');
    map().placeRequested.emit('XX2');
    await stable();
    expect(map().selectedId()).toBe('XX2');
    map().entitySelected.emit('XX2');
    await stable();
    expect(map().selectedId()).toBeNull();
    expect(link().searchParams.has('place')).toBe(false);
  });

  it('draws a level from its GeoJSON when its tiles fail, and frames a place its keys ask for', async () => {
    const source = new TiledMunicipalities();
    const { map, stable } = await open(`/embed/map?${QUERY}&level=lau`, source);
    const tiles = map().boundaries()!;
    expect(isTiled(tiles)).toBe(true);
    const fit = vi.spyOn(map(), 'fitBox').mockReturnValue(true);
    map().placeRequested.emit('XX_21');
    await stable();
    expect(fit).toHaveBeenCalledWith([0.2, 0.1, 0.4, 0.3], 48, 11);
    expect(source.requested).toEqual(['bounds-lau']);
    map().boundaryTilesFailed.emit((tiles as MapTileBoundaries).url);
    await stable();
    expect(isTiled(map().boundaries()!)).toBe(false);
    expect(source.requested).toEqual(['bounds-lau', 'boundaries-lau']);
  });

  it('says that a place of the link is unknown, or not at the level shown', async () => {
    const { el, go } = await open(`/embed/map?${QUERY}&level=nuts3&place=NOPE`);
    const notice = () => el.querySelector('.notice')?.textContent?.trim();
    expect(notice()).toBe('“NOPE” is not a place on this map.');
    await go(`/embed/map?${QUERY}&level=nuts3&place=XX`);
    expect(notice()).toBe('Testland is not on the map by region; no place is selected.');
    await go(`/embed/map?${QUERY}&level=nuts3&place=XX1`);
    expect(notice()).toBeUndefined();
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

  it('shows the published values and says why when the method changed between the two years', async () => {
    const url = '/embed/map?dataset=xx-frost&indicator=frost&level=nuts3&period=2025&values=change';
    const { el, map, go } = await open(`${url}&from=2022`, new BrokenSeries());
    expect(map().values().get('XX1')).toBe(91.85);
    expect(el.querySelector('.notice')?.textContent).toContain('the method changed in 2023');
    await go(`${url}&from=2023`);
    expect(map().values().get('XX1')).toBeCloseTo((91.85 / 93.74 - 1) * 100, 10);
    expect(el.querySelector('.notice')).toBeNull();
  });
});
