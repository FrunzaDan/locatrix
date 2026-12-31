import { FakeDataSource, testOverlay } from '../../testing/fake-data-source';
import { openGodsEye } from '../../testing/gods-eye-page';
import { timetableCatalog } from '../../testing/test-timetable-catalog';
import type { MapPosition } from '../../shared/map/choropleth-map/map-types';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from './timetable/timetable-clock.service';

const TRAIN = { layerId: TIMETABLE_TRAINS_LAYER, featureId: 'Rail One|100|2026-12-14' };
const VIEW = '0.5,0.5,8';
const LINK = '/gods-eye?layer=none&trains=1&tdate=2026-12-14&ttime=0115';

/** God's Eye with the trains on, and a map that answers each move at once, as the drawn one does. */
async function setup(url = `${LINK}&view=${VIEW}`) {
  const opened = await openGodsEye(
    url,
    new FakeDataSource({ ...timetableCatalog(), overlays: [testOverlay()] }),
  );
  const { router, stable, detect, state } = opened;
  const map = opened.map();
  const moveTo = (center: MapPosition) =>
    map.viewChanged.emit({ center: [center[0], center[1]], zoom: 8, pitch: 0, bearing: 0 });
  const centred = vi.spyOn(map, 'centerOn').mockImplementation((position) => {
    moveTo(position);
    return true;
  });
  const flown = vi.spyOn(map, 'flyToView').mockImplementation((view) => {
    map.viewChanged.emit(view);
    return true;
  });
  await stable();
  await stable();
  const clock = state(TimetableClock);
  const follow = state(GodsEyeFollow);
  const navigate = vi.spyOn(router, 'navigate');
  const param = (name: string) => router.parseUrl(router.url).queryParamMap.get(name);
  /** The clock runs on by some minutes, a step at a time, the page and the router keeping up. */
  const run = async (steps: number) => {
    for (let i = 0; i < steps; i++) {
      clock.advance(120);
      detect();
      await stable();
    }
  };
  /** The train followed; the clock "plays" by the steps of `run` alone. */
  const ride = async () => {
    follow.select(TRAIN);
    follow.toggleFollow();
    clock.speed.set(60);
    await stable();
    await run(1);
    navigate.mockClear();
    centred.mockClear();
    flown.mockClear();
  };
  /** The view of the camera's last move, as the link writes it. */
  const lastView = () => `${centred.mock.lastCall![0].join(',')},8`;
  return { ...opened, clock, follow, navigate, centred, flown, param, run, ride, lastView, moveTo };
}

describe('GodsEyeUrl, the view while a vehicle is followed', () => {
  it('writes nothing while the playing clock moves the camera, and the view once on pause', async () => {
    const { clock, follow, navigate, centred, param, run, ride, lastView, stable } = await setup();
    await ride();
    const view = param('view');
    await run(5);
    expect(centred).toHaveBeenCalledTimes(5);
    expect(follow.following()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(param('view')).toBe(view);

    clock.pause();
    await stable();
    await stable();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(param('view')).toBe(lastView());
    expect(param('view')).not.toBe(view);
    expect(param('ttime')).toBe('0127');
  });

  it('writes the view once when the following stops while the clock plays on', async () => {
    const { follow, navigate, param, run, ride, lastView, stable } = await setup();
    await ride();
    await run(3);
    follow.stop();
    await stable();
    await run(3);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(param('view')).toBe(lastView());
  });

  it('writes another change at once, with the view and the time of that moment, and keeps following', async () => {
    const { follow, navigate, flown, param, run, ride, lastView, state, stable } = await setup();
    await ride();
    await run(3);
    state(GodsEyeOverlays).toggleOverlay(testOverlay().id, true);
    await stable();
    await stable();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(param('overlays')).toBe(testOverlay().id);
    expect(param('view')).toBe(lastView());
    expect(param('ttime')).toBe('0123');
    await run(3);
    // The link's older view is no move of the camera, and the overlay stays.
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(flown).not.toHaveBeenCalled();
    expect(follow.following()).toBe(true);
    expect(state(GodsEyeOverlays).activeOverlayIds()).toEqual([testOverlay().id]);
  });

  it('gives a link that had no view one on pause', async () => {
    const { clock, param, run, follow, lastView, stable } = await setup(LINK);
    expect(param('view')).toBeNull();
    clock.speed.set(60);
    follow.select(TRAIN);
    follow.toggleFollow();
    await stable();
    await run(3);
    clock.pause();
    await stable();
    expect(param('view')).toBe(lastView());
  });

  it('writes each camera move when nothing is followed, also while the clock plays', async () => {
    const { clock, navigate, param, moveTo, stable } = await setup();
    clock.speed.set(60);
    await stable();
    for (const x of [0.1, 0.2]) {
      moveTo([x, 0.3]);
      await stable();
      expect(param('view')).toBe(`${x},0.3,8`);
    }
    expect(navigate).toHaveBeenCalledTimes(2);
  });
});
