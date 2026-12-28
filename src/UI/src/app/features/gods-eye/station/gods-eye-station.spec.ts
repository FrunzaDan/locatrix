import { Observable, of } from 'rxjs';
import { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import { FakeDataSource, testOverlay } from '../../../testing/fake-data-source';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import { GodsEyeFollow } from '../follow/gods-eye-follow.service';
import { GodsEyeSelection } from '../gods-eye-selection.service';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeStation } from './gods-eye-station.service';
import { REACH_LAYER, REACH_WAY_LAYER } from './station-map';

/** Testland with its three stations on the map (Gamma stands somewhere there; the timetable has no position for it). */
class StationsDataSource extends FakeDataSource {
  constructor() {
    super({
      ...timetableCatalog(),
      overlays: [
        testOverlay({
          id: 'xx-rail-stations',
          title: 'Stations',
          geometry: 'point',
          properties: [{ id: 'code', name: 'Code', kind: 'text' }],
          style: {},
        }),
        testOverlay(),
      ],
    });
  }

  override overlay(id: string): Observable<OverlayCollection> {
    return id !== 'xx-rail-stations'
      ? super.overlay(id)
      : of({
          type: 'FeatureCollection',
          features: ['Alpha', 'Beta', 'Gamma', 'Unknown'].map((name, i): OverlayFeature => ({
            type: 'Feature',
            id: String(i + 1),
            properties: { id: String(i + 1), name, code: String(i + 1) },
            geometry: { type: 'Point', coordinates: [0.2 * (i + 1), 0.2] },
          })),
        });
  }
}

// Monday 2026-12-14: R 100 leaves Alpha at 01:00, IR 200 at 23:50.
const at = (time: string, code = '1', more = '') =>
  `/gods-eye?overlays=xx-rail-stations&feature=xx-rail-stations/${code}&tdate=2026-12-14&ttime=${time}${more}`;
const open = (url: string) => openGodsEye(url, new StationsDataSource());
const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const get = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const rows = (el: HTMLElement) => [
  ...el.querySelectorAll<HTMLButtonElement>('lx-train-calls button'),
];

describe('a railway station on God’s Eye', () => {
  it('lists its next scheduled departures at the clock’s time, then its arrivals', async () => {
    const page = await open(at('0050'));
    expect(rows(page.el).slice(0, 3).map(text)).toEqual([
      '01:00 R 100 → Gamma Rail One · next stops: Beta, Gamma',
      '23:50 IR 200 → Beta Rail Two',
      '01:00 R 100 → Gamma 15 Dec 2026 · Rail One · next stops: Beta, Gamma',
    ]);
    expect(text(get(page.el, 'station-when'))).toBe(
      'Scheduled from 00:50 on 14 Dec 2026, not live.',
    );

    await page.router.navigateByUrl(at('0010', '2').replace('12-14', '12-15'));
    await page.stable();
    const beta = page.el;
    const arrivals = beta.querySelector<HTMLElement>('mat-button-toggle[value="arrival"] button')!;
    arrivals.click();
    await page.stable();
    // IR 200 started on Monday and calls on Tuesday after midnight.
    expect(text(rows(beta)[0])).toBe('00:20 IR 200 from Alpha Rail Two · ends here');
  });

  it('follows the train of a row: trains on, the clock at its start, and the station kept', async () => {
    const page = await open(at('0050'));
    rows(page.el)[0].click();
    await page.stable();
    const clock = page.state(TimetableClock);
    const follow = page.state(GodsEyeFollow);
    expect([clock.enabled(), clock.date(), clock.timeText()]).toEqual([
      true,
      '2026-12-14',
      '01:00',
    ]);
    expect([follow.selected()?.label, follow.following()]).toEqual(['R 100', true]);
    expect(document.activeElement?.closest('lx-gods-eye-vehicle-card')).not.toBeNull();
    page.detect();
    await page.stable();
    // The link keeps what was asked for.
    expect(page.router.url).toContain('ttime=0050');
    expect(page.router.url).not.toContain('trains=1');
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    page.el.querySelector('lx-choropleth-map')!.append(canvas);
    page.el.querySelector<HTMLElement>('lx-gods-eye-vehicle-card header button')!.click();
    await page.stable();
    expect([clock.enabled(), clock.timeText()]).toEqual([false, '00:50']);
    expect(rows(page.el).length).toBeGreaterThan(0);
    // The keyboard goes on from the list it came from.
    expect(document.activeElement?.id).toBe('station-board-title');
  });

  it('leaves the clock alone for a train already under way', async () => {
    const page = await open(at('0130', '2'));
    rows(page.el)[0].click();
    await page.stable();
    expect(page.state(TimetableClock).timeText()).toBe('01:30');
    expect(page.state(GodsEyeFollow).running()).toBe(true);
  });

  it('shows the stations reached only when asked, says what is left out, and gives the way', async () => {
    const page = await open(at('0050'));
    const station = page.state(GodsEyeStation);
    expect(station.reach()).toBeNull();
    const button = get(page.el, 'station-reach')!;
    expect(text(button)).toBe('Show on the map');
    button.click();
    await page.stable();
    expect(text(button)).toBe('Hide from the map');
    expect(station.layers().map((l) => l.id)).toEqual([REACH_LAYER]);
    expect(text(get(page.el, 'station-reach-summary'))).toBe(
      'Stations reached within 3 hours from 00:50 on 14 Dec 2026: 2',
    );
    expect(page.el.textContent).toContain('These are stations, not areas');
    expect(page.el.textContent).toContain('at least 5 minutes');
    // Gamma has no position in the timetable.
    expect(text(get(page.el, 'station-unplaced'))).toMatch(/not known: 1\.$/);
    const reached = [...page.el.querySelectorAll<HTMLButtonElement>('.reached button')];
    expect(reached.map(text)).toEqual([
      'Beta 1 h 10 min · R 100 02:00',
      'Gamma 1 h 40 min · R 100 · not on the map 02:30',
    ]);
    reached[0].click();
    await page.stable();
    expect(text(get(page.el, 'station-way'))).toContain('Route to Beta');
    expect(text(get(page.el, 'station-way'))).toContain(
      '01:00 Alpha → 02:00 Beta R 100 · Rail One',
    );
    expect(station.layers().map((l) => l.id)).toEqual([REACH_WAY_LAYER, REACH_LAYER]);
    page.detect();
    await page.stable();
    expect(page.router.url).toContain('reach=1');
    expect(page.router.url).toContain('way=2');
    expect(page.router.url).toContain('ttime=0050');
  });

  it('opens a link with the reach and its way; a click on a reached point changes the way', async () => {
    const page = await open(at('0050', '1', '&reach=1&way=2'));
    const station = page.state(GodsEyeStation);
    expect(station.way()?.station.name).toBe('Beta');
    page.map().featureSelected.emit({ layerId: REACH_LAYER, featureId: '2', properties: {} });
    await page.stable();
    expect(station.way()).toBeNull();
    // Still the station's card.
    expect(text(get(page.el, 'station-reach'))).toBe('Hide from the map');
  });

  it('ends the reach with the station, and does not start it for the next one', async () => {
    const page = await open(at('0050', '1', '&reach=1'));
    page
      .map()
      .featureSelected.emit({ layerId: 'test-stations', featureId: 'none', properties: {} });
    await page.stable();
    page.detect();
    await page.stable();
    const station = page.state(GodsEyeStation);
    expect(station.layers()).toEqual([]);
    expect(page.router.url).not.toContain('reach=1');
    page
      .map()
      .featureSelected.emit({ layerId: 'xx-rail-stations', featureId: '2', properties: {} });
    await page.stable();
    expect(station.reachOn()).toBe(false);
  });

  it('holds the reach while the clock plays', async () => {
    const page = await open(at('0050', '1', '&reach=1'));
    const clock = page.state(TimetableClock);
    const station = page.state(GodsEyeStation);
    clock.speed.set(60);
    clock.advance(600);
    expect(station.reach()?.seconds).toBe(50 * 60);
    clock.pause();
    expect(station.reach()?.seconds).toBe(60 * 60);
  });

  it('says when nothing is reached, when a way is not, and when the timetable lacks the station', async () => {
    const none = await open(at('0300', '1', '&reach=1&way=2'));
    expect(text(get(none.el, 'station-reach-summary'))).toContain('No station can be reached');
    expect(none.el.querySelector('.reached')).toBeNull();
    await none.router.navigateByUrl(at('0050', '4'));
    await none.stable();
    expect(get(none.el, 'station-unknown')).not.toBeNull();
    expect(get(none.el, 'station-reach')).toBeNull();
  });

  it('lists the trains of each station chosen from the current time', async () => {
    const page = await open('/gods-eye?overlays=xx-rail-stations&feature=xx-rail-stations/1');
    const clock = page.state(TimetableClock);
    const old = new Date('2026-12-14T06:00:00Z');
    clock.now.set(old);
    page.state(GodsEyeSelection).selectFeature({ layerId: 'xx-rail-stations', featureId: '2' });
    await page.stable();
    expect(page.state(GodsEyeStation).code()).toBe('2');
    expect(clock.now()).not.toBe(old);
  });
});
