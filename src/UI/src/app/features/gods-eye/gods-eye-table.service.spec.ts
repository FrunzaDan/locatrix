import { TestBed } from '@angular/core/testing';
import { NEVER, throwError } from 'rxjs';
import { FakeDataSource, testCatalog, testOverlay } from '../../testing/fake-data-source';
import { FlaggedDataSource } from '../../testing/flagged-data';
import {
  FiresDataSource,
  OneFeatureDataSource,
  OverlayDataSource,
  TiledOverlayDataSource,
} from '../../testing/gods-eye-overlay-data';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { openGodsEye } from '../../testing/gods-eye-page';

// God's Eye table view (GodsEyeTable) and keyboard use.

describe("God's Eye keyboard and table view", () => {
  const notice = (el: HTMLElement) => el.querySelector('lx-link-notice [role="status"]');
  const tablePanel = (el: HTMLElement) =>
    el.querySelector<HTMLElement>('[aria-labelledby="gods-eye-table-title"]');
  const openTable = async (el: HTMLElement, stable: () => Promise<void>) => {
    el.querySelector<HTMLButtonElement>('.show-table')!.click();
    await stable();
    await stable();
  };
  const row = (scope: HTMLElement, name: string) =>
    [...scope.querySelectorAll('tr')].find((tr) => tr.textContent?.includes(name))!;

  it('lists every place of the map with its value, rank and flag, and keeps a level-one heading', async () => {
    const { el, stable } = await openGodsEye(
      '/gods-eye?layer=xx-population/population',
      new FlaggedDataSource(),
    );
    await openTable(el, stable);
    const table = tablePanel(el)!;
    expect(table.querySelector('h2')?.textContent).toContain('Table of the map');
    expect(document.activeElement?.id).toBe('gods-eye-table-title');
    expect(el.querySelector('h1')?.textContent).toContain("God's Eye");
    expect(el.querySelector('.layers')).toBeNull(); // the table takes the layer panel's place
    const north = row(table, 'North');
    expect(north.textContent).toContain('100 people');
    expect(north.querySelector('lx-value-flag')?.textContent).toContain('provisional');
    expect(row(table, 'South').querySelector('td')?.textContent?.trim()).toBe('1');
  });

  it('opens a place chosen in the table, then gives the focus back to the button that opened it', async () => {
    const { el, router, stable } = await openGodsEye('/gods-eye');
    await openTable(el, stable);
    row(tablePanel(el)!, 'North').querySelector<HTMLButtonElement>('button.select')!.click();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX1');
    expect(el.querySelector('[aria-label="Place details"] h2')?.textContent).toContain('North');
    tablePanel(el)!
      .querySelector<HTMLButtonElement>('button[aria-label="Close the table"]')!
      .click();
    await stable();
    await stable();
    expect(tablePanel(el)).toBeNull();
    expect(document.activeElement?.classList.contains('show-table')).toBe(true);
  });

  it('lists the points of an active overlay with their tooltip values and opens one from the table', async () => {
    const { el, router, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(),
    );
    await openTable(el, stable);
    const features = tablePanel(el)!.querySelector<HTMLElement>('lx-feature-table')!;
    expect(features.textContent).toContain('Station type');
    expect(row(features, 'Hilltop').textContent).toContain('Synoptic');
    row(features, 'Hilltop').querySelector<HTMLButtonElement>('button.select')!.click();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('feature')).toBe('xx-stations/s1');
    expect(el.querySelector('[aria-label="Map feature details"] h2')?.textContent).toContain(
      'Hilltop',
    );
  });

  it('says that a layer or the mapped values could not be loaded, or still load', async () => {
    const failing = new OverlayDataSource(['xx-stations']);
    failing.observations = () => throwError(() => new Error('offline'));
    const failed = await openGodsEye(
      '/gods-eye?layer=xx-population/population&overlays=xx-stations&table=1',
      failing,
    );
    const words = tablePanel(failed.el)!.textContent;
    expect(words).toContain('The values of this dataset could not be loaded.');
    expect(words).toContain('Weather stations could not be loaded.');
    TestBed.resetTestingModule();

    const slow = new OverlayDataSource();
    slow.overlay = () => NEVER;
    const waiting = await openGodsEye('/gods-eye?overlays=xx-stations&table=1', slow);
    expect(tablePanel(waiting.el)!.textContent).toContain('Loading Weather stations…');
  });

  const overlayCount = async (source: FakeDataSource) => {
    const { el, stable } = await openGodsEye('/gods-eye?overlays=xx-stations', source);
    await openTable(el, stable);
    const features = tablePanel(el)!.querySelector<HTMLElement>('lx-feature-table')!;
    return features.querySelector('[lxFeatureCount]')!.textContent!.replace(/\s+/g, ' ').trim();
  };

  it('lists only the features of the year the map shows for an overlay by year (ADR-0045)', async () => {
    // Hilltop's "since" is 1961; Valley has none, so it belongs to no year.
    const timed = testOverlay({
      period: '1960–1961',
      time: { property: 'since', resolution: 'year' },
    });
    const { el, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-stations',
      new FakeDataSource({ ...testCatalog(), overlays: [timed] }),
    );
    await openTable(el, stable);
    const features = tablePanel(el)!.querySelector<HTMLElement>('lx-feature-table')!;
    expect(features.querySelector('tbody')?.textContent).toContain('Hilltop');
    expect(features.querySelector('tbody')?.textContent).not.toContain('Valley');
    const count = features.querySelector('[lxFeatureCount]')!.textContent!;
    expect(count.replace(/\s+/g, ' ').trim()).toBe('1 point');
  });

  it('counts the rows of an overlay table in the plural form: several points', async () => {
    expect(await overlayCount(new OverlayDataSource())).toBe('2 points');
  });

  it('counts the rows of an overlay table in the plural form: one area', async () => {
    expect(await overlayCount(new OneFeatureDataSource('polygon'))).toBe('1 area');
  });

  it('keeps the open table in the link', async () => {
    const { el, router, stable } = await openGodsEye('/gods-eye');
    expect(router.parseUrl(router.url).queryParamMap.get('table')).toBeNull();
    await openTable(el, stable);
    expect(router.parseUrl(router.url).queryParamMap.get('table')).toBe('1');
    tablePanel(el)!
      .querySelector<HTMLButtonElement>('button[aria-label="Close the table"]')!
      .click();
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('table')).toBeNull();
  });

  it('opens the table from a link', async () => {
    const { el } = await openGodsEye('/gods-eye?layer=xx-population/population&table=1&place=XX1');
    expect(tablePanel(el)).not.toBeNull();
    expect(row(tablePanel(el)!, 'North').textContent).toContain('100 people');
    expect(notice(el)).toBeNull();
  });

  it('shows the map for a table setting it cannot use, and says so', async () => {
    const { el } = await openGodsEye('/gods-eye?table=maybe');
    expect(tablePanel(el)).toBeNull();
    expect(notice(el)?.textContent).toContain(
      '“maybe” is not a table setting (1); showing the map.',
    );
  });

  it('offers the download for an overlay drawn from tiles, whose features the app never has', async () => {
    const { el, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-areas',
      new TiledOverlayDataSource(),
    );
    await openTable(el, stable);
    const table = tablePanel(el)!;
    expect(table.textContent).toContain('drawn from map tiles');
    expect(table.querySelector('a[download="xx-areas.geojson"]')).not.toBeNull();
    expect(table.querySelector('lx-feature-table')).toBeNull();
  });

  it('lists the features of a tiled overlay for the year its file holds, and offers the download for another', async () => {
    const { el, state, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-fires&table=1',
      new FiresDataSource(),
    );
    expect(tablePanel(el)!.querySelector('lx-feature-table')?.textContent).toContain('Hilltop');
    expect(tablePanel(el)!.textContent).not.toContain('drawn from map tiles');
    state(GodsEyeOverlays).setOverlayYear('xx-fires', '2024');
    await stable();
    expect(tablePanel(el)!.querySelector('lx-feature-table')).toBeNull();
    expect(tablePanel(el)!.textContent).toContain('drawn from map tiles');
    expect(tablePanel(el)!.textContent).toContain('Only a part or an overview of the layer');
  });

  it('gives the map the place names and the indicator direction, and selects a place asked for from the keyboard', async () => {
    const { map, router, stable } = await openGodsEye('/gods-eye');
    expect(map().placeName()!('XX2')).toBe('South');
    expect(map().direction()).toBeUndefined();
    map().placeRequested.emit('XX2');
    await stable();
    expect(router.parseUrl(router.url).queryParamMap.get('place')).toBe('XX2');
  });
});
