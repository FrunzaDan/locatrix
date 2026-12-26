import { TestBed } from '@angular/core/testing';
import { FakeDataSource } from '../../../../testing/fake-data-source';
import { openGodsEye } from '../../../../testing/gods-eye-page';
import { timetableCatalog } from '../../../../testing/test-timetable-catalog';
import { GodsEyeFollow } from '../../follow/gods-eye-follow.service';
import { GodsEyeCamera } from '../../gods-eye-camera.service';
import { GodsEyePanels } from '../../gods-eye-panels.service';
import { GodsEyePlace } from '../../gods-eye-place.service';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from '../timetable-clock.service';
import { GodsEyeTrainDay } from './gods-eye-train-day.service';

// "Play the whole day" (ADR-0137): the clock from 00:00 to the end of one date, then everything as it was.

async function open(url = '/gods-eye') {
  const page = await openGodsEye(url, new FakeDataSource(timetableCatalog()));
  const stable = async () => {
    for (let i = 0; i < 4; i++) {
      await page.stable();
    }
  };
  await stable();
  document.body.append(page.el);
  const find = (id: string) => page.el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  return {
    ...page,
    stable,
    find,
    clock: page.state(TimetableClock),
    day: page.state(GodsEyeTrainDay),
  };
}

const at = (clock: TimetableClock) => [clock.enabled(), clock.chosenDate(), clock.chosenSeconds()];

/** Frames given by hand, so that no time passes between them. */
function frames() {
  let next: FrameRequestCallback | null = null;
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    next = f;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => (next = null));
  return (now: number) => next?.(now);
}

function reduceMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: query.includes('prefers-reduced-motion'),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe('GodsEyeTrainDay', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.body.replaceChildren();
  });

  it('starts from the layer panel at 00:00 with the trains on and the country framed, then puts all back', async () => {
    const { find, clock, day, stable, state } = await open();
    const reset = vi.spyOn(state(GodsEyeCamera), 'resetView');
    expect([clock.playing(), day.active()]).toEqual([false, false]);
    expect(find('train-day-start')?.textContent).toContain('Play the whole day');
    find('train-day-start')!.click();
    await stable();
    expect(reset).toHaveBeenCalledOnce();
    expect([clock.enabled(), clock.playing(), clock.speed()]).toEqual([true, true, 900]);
    clock.pause();
    expect(clock.seconds()).toBeLessThan(6 * 3600);
    await stable();
    expect(find('timeline-clock')?.hidden).toBe(false);
    expect(find('timeline-clock')?.textContent).toContain('Scheduled, not live');
    expect(find('train-day-count')?.textContent).toMatch(/^Trains under way: \d+$/);

    find('train-day-stop')!.click();
    await stable();
    expect(at(clock)).toEqual([false, null, null]);
    expect(day.active()).toBe(false);
    expect(find('train-day-stop')).toBeNull();
  });

  it('does not play by itself from a link: the timeline offers it beside the clock', async () => {
    const { find, clock, day } = await open('/gods-eye?trains=1');
    expect([clock.enabled(), clock.playing(), day.active()]).toEqual([true, false, false]);
    expect(find('timeline-clock')?.querySelector('[data-testid="train-day-start"]')).not.toBeNull();
  });

  it('gives back trains that were on, with their clock', async () => {
    const { clock, day, stable } = await open('/gods-eye?trains=1&tdate=2026-12-14&ttime=0130');
    day.start();
    await stable();
    clock.pause();
    expect(clock.chosenDate()).toBe('2026-12-14');
    day.stop();
    await stable();
    expect(at(clock)).toEqual([true, '2026-12-14', 5400]);
  });

  it('keeps a time the reader set, and ends when the trains are switched off', async () => {
    const { clock, day, stable } = await open('/gods-eye?trains=1&tdate=2026-12-14&ttime=0130');
    day.start();
    await stable();
    clock.pause();
    clock.chosenSeconds.set(12 * 3600);
    await stable();
    expect(day.active()).toBe(true);
    day.stop();
    expect(at(clock)).toEqual([true, '2026-12-14', 12 * 3600]);

    day.start();
    await stable();
    clock.setEnabled(false);
    await stable();
    expect(day.active()).toBe(false);
    expect(at(clock)).toEqual([false, '2026-12-14', 12 * 3600]);
  });

  it('stops at the end of the date, and plays it again from there', async () => {
    const { clock, day, stable } = await open('/gods-eye?trains=1&tdate=2026-12-14&ttime=0130');
    day.start();
    await stable();
    clock.advance(90_000, true);
    expect([clock.playing(), ...at(clock)]).toEqual([false, true, '2026-12-14', 86_399]);
    expect(day.active()).toBe(true);
    day.togglePlay();
    expect(clock.playing()).toBe(true);
    clock.pause();
    expect(clock.seconds()).toBe(0);
  });

  it('moves the trains at most 15 times a second, and skips nothing after a pause of the page', async () => {
    const { clock } = await open('/gods-eye?trains=1&tdate=2026-12-14&ttime=0000');
    const frame = frames();
    clock.play(900, true);
    frame(16);
    frame(33);
    expect(clock.seconds()).toBe(0);
    frame(100);
    expect(clock.seconds()).toBeCloseTo(90);
    // Hidden for ten minutes.
    frame(600_100);
    expect(clock.seconds()).toBeCloseTo(90 + 225);
    clock.pause();
  });

  it('steps by the hour under reduced motion, and never plays', async () => {
    reduceMotion();
    const { find, clock, day, stable } = await open('/gods-eye?trains=1&tdate=2026-12-14');
    expect(find('train-day-start')?.textContent).toContain('See the whole day by the hour');
    find('train-day-start')!.click();
    await stable();
    expect([clock.playing(), clock.seconds()]).toEqual([false, 0]);
    expect(find('timeline-clock-play')).toBeNull();
    expect(find('train-day-previous')?.getAttribute('aria-disabled')).toBe('true');
    find('train-day-next')!.click();
    await stable();
    expect(clock.seconds()).toBe(3600);
    expect(find('timeline-clock')?.textContent).toContain('01:00. Trains under way: 1');
    clock.chosenSeconds.set(5400);
    day.stepHour(false);
    expect(clock.seconds()).toBe(3600);
    clock.chosenSeconds.set(23 * 3600 + 60);
    day.stepHour(true);
    expect(clock.seconds()).toBe(23 * 3600);
  });

  it('ends when a card follows a train, whose close puts back what was there before the day', async () => {
    const { clock, day, stable, state } = await open();
    day.start();
    await stable();
    state(GodsEyeFollow).followFrom({ layerId: TIMETABLE_TRAINS_LAYER, featureId: 'x' }, () =>
      clock.chosenSeconds.set(5400),
    );
    await stable();
    expect([day.active(), clock.playing()]).toEqual([false, false]);
    state(GodsEyeFollow).clear();
    expect(at(clock)).toEqual([false, null, null]);
  });

  it('uncovers the map and the clock on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      media: query,
      matches: query === '(max-width: 960px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { day, stable, state, clock } = await open('/gods-eye?place=XX1');
    state(GodsEyePanels).setPanelOpen(true);
    day.start();
    await stable();
    clock.pause();
    expect(state(GodsEyePanels).panelOpen()).toBe(false);
    expect(state(GodsEyePlace).selectedId()).toBeNull();
  });

  it('is not offered where no timetable is published', async () => {
    TestBed.resetTestingModule();
    const { el, state } = await openGodsEye('/gods-eye', new FakeDataSource());
    expect(el.querySelector('[data-testid="train-day-start"]')).toBeNull();
    state(GodsEyeTrainDay).start();
    expect(state(TimetableClock).enabled()).toBe(false);
  });
});
