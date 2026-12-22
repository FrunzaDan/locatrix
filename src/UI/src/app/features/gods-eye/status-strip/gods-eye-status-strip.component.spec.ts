import { FakeDataSource } from '../../../testing/fake-data-source';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { OverlayDataSource } from '../../../testing/gods-eye-overlay-data';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import { GodsEyeArea } from '../area/gods-eye-area.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';

describe("God's Eye status strip", () => {
  const strip = (el: HTMLElement) => el.querySelector<HTMLElement>('lx-gods-eye-status-strip')!;

  it('is a named group, not a live region, and shows the readout and the build date', async () => {
    const { el } = await openGodsEye('/gods-eye?place=XX1');
    const host = strip(el);
    expect(host.getAttribute('aria-label')).toBe('Map status');
    expect(host.getAttribute('aria-live')).toBeNull();
    expect(host.getAttribute('role')).toBe('group');
    const text = host.textContent ?? '';
    expect(text).toContain('North');
    expect(text).toContain('Data updated');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/admin');
  });

  it('shows the pointer position only while the pointer is over the map', async () => {
    const { el, state, detect } = await openGodsEye('/gods-eye');
    expect(strip(el).textContent).not.toContain('°');
    state(GodsEyeViewport).cursor.set([21.22724, 45.74887]);
    detect();
    expect(strip(el).textContent).toContain('45.74887° N, 21.22724° E');
    state(GodsEyeViewport).cursor.set(null);
    detect();
    expect(strip(el).textContent).not.toContain('°');
  });

  it('counts the layers on and the features in the view it is told about', async () => {
    const { el, state, detect } = await openGodsEye(
      '/gods-eye?overlays=xx-stations',
      new OverlayDataSource(),
    );
    state(GodsEyeViewport).box.set([-180, -90, 180, 90]);
    detect();
    expect(strip(el).textContent).toContain('1 map layer');
    expect(strip(el).textContent).toContain('2 features in or crossing the view');
  });

  it('counts only the layers switched on: the trains without the lines under them, no drawing tool', async () => {
    const { el, state, stable } = await openGodsEye(
      '/gods-eye?trains=1&tdate=2026-12-14&ttime=0130',
      new FakeDataSource(timetableCatalog()),
    );
    state(GodsEyeViewport).box.set([-180, -90, 180, 90]);
    await stable();
    expect(state(GodsEyeViewport).featureLayers().length).toBe(2);
    expect(strip(el).textContent).toContain('1 map layer ·');
    expect(strip(el).textContent).toContain('1 feature in or crossing the view');
    state(GodsEyeArea).start('circle');
    await stable();
    expect(state(GodsEyeViewport).featureLayers().length).toBe(5);
    expect(strip(el).textContent).toContain('1 map layer ·');
  });
});
