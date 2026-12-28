import { WritableSignal } from '@angular/core';
import { FakeDataSource } from '../../../testing/fake-data-source';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { PerYearDataSource } from '../../../testing/per-year-data';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';
import { GodsEyeValues } from '../gods-eye-values.service';

// The timeline bar of God's Eye (wave B, ADR-0074): sections shown per state, the period player, the scheduled clock.
// The live section is checked with the live layers in live/gods-eye-live.spec.ts.

const bar = (el: HTMLElement) => el.querySelector<HTMLElement>('lx-gods-eye-timeline .bar');
const section = (el: HTMLElement, name: string) =>
  el.querySelector<HTMLElement>(`lx-gods-eye-timeline [data-testid="timeline-${name}"]`);
const tabs = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLButtonElement>('lx-gods-eye-timeline .tabs button')].map((b) =>
    b.textContent?.trim(),
  );
const tab = (el: HTMLElement, label: string) =>
  [...el.querySelectorAll<HTMLButtonElement>('lx-gods-eye-timeline .tabs button')].find(
    (b) => b.textContent?.trim() === label,
  )!;
const said = (el: HTMLElement) =>
  el.querySelector('lx-gods-eye-timeline > [role="status"]')?.textContent?.trim() ?? '';

async function openTrains(
  url = '/gods-eye?layer=xx-population/population&trains=1&tdate=2026-12-14&ttime=0130',
) {
  const page = await openGodsEye(url, new FakeDataSource(timetableCatalog()));
  const stable = async () => {
    for (let i = 0; i < 3; i++) {
      await page.stable();
    }
  };
  await stable();
  const clock = page.state(TimetableClock);
  return { ...page, stable, clock };
}

describe("God's Eye timeline bar", () => {
  afterEach(() => sessionStorage.clear());

  it('shows nothing with no indicator and nothing scheduled or live', async () => {
    const { el } = await openGodsEye('/gods-eye?layer=none');
    expect(bar(el)).toBeNull();
  });

  it('shows the period of the fill, with the player that drives the period shown', async () => {
    const { el, router, stable, state } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&period=2024',
      new PerYearDataSource(),
    );
    await stable();
    expect(bar(el)?.getAttribute('aria-label')).toBe('Time on the map');
    expect(bar(el)?.querySelector('.label')?.textContent?.trim()).toBe('Period');
    expect(tabs(el)).toEqual([]);
    expect(section(el, 'period')?.querySelector('.value')?.textContent?.trim()).toBe('2024');
    // The panel keeps the Period select; the player has left it for the bar.
    expect(el.querySelector('.layers lx-period-player')).toBeNull();
    const back = section(el, 'period')!.querySelector<HTMLButtonElement>('lx-period-player .back')!;
    back.click();
    await stable();
    expect(state(GodsEyeValues).selectedPeriod()).toBe('2023');
    expect(router.parseUrl(router.url).queryParamMap.get('period')).toBe('2023');
    expect(section(el, 'period')?.querySelector('.value')?.textContent?.trim()).toBe('2023');
  });

  it('opens the scheduled clock beside the period when the trains are on, and remembers the choice', async () => {
    const { el, stable } = await openTrains();
    expect(tabs(el)).toEqual(['Period', 'Scheduled clock']);
    tab(el, 'Scheduled clock').click();
    await stable();
    expect(section(el, 'clock')?.hidden).toBe(false);
    expect(section(el, 'period')?.hidden).toBe(true);
    expect(sessionStorage.getItem('lx-gods-eye-timeline')).toBe('clock');
    tab(el, 'Period').click();
    await stable();
    expect(section(el, 'period')?.hidden).toBe(false);
    expect(section(el, 'clock')?.hidden).toBe(true);
    expect(sessionStorage.getItem('lx-gods-eye-timeline')).toBe('period');
  });

  it('shows the clock: chip, date within the validity, time as text; the panel keeps only the switch and details', async () => {
    const { el } = await openTrains();
    const clock = section(el, 'clock')!;
    expect(clock.textContent).toContain('Scheduled, not live');
    const date = clock.querySelector<HTMLInputElement>('[data-testid="timetable-date"]')!;
    expect([date.min, date.max, date.value]).toEqual(['2026-12-13', '2027-12-11', '2026-12-14']);
    expect(clock.querySelector('[data-testid="timetable-time"]')?.textContent?.trim()).toBe(
      '01:30',
    );
    expect(clock.querySelector('#timetable-time')?.getAttribute('aria-label')).toBe(
      'Time of day of the scheduled trains',
    );
    const panel = el.querySelector('.layers lx-gods-eye-timetable')!;
    expect(panel.querySelector('[data-testid="timetable-date"]')).toBeNull();
    expect(panel.querySelector('mat-slider')).toBeNull();
    expect(panel.textContent).toContain('01:30');
    expect(panel.textContent).toContain('in the timeline along the bottom of the map');
  });

  it('sets the date from the picker and ignores text that is not a date', async () => {
    const { el, clock } = await openTrains();
    const date = section(el, 'clock')!.querySelector<HTMLInputElement>(
      '[data-testid="timetable-date"]',
    )!;
    date.value = '2027-01-04';
    date.dispatchEvent(new Event('change'));
    expect(clock.chosenDate()).toBe('2027-01-04');
    date.value = '';
    date.dispatchEvent(new Event('change'));
    expect(clock.chosenDate()).toBe('2027-01-04');
    // Half typed or outside the timetable: not taken, and the field shows the clock's date again once left.
    date.value = '0202-01-04';
    date.dispatchEvent(new Event('change'));
    expect(clock.chosenDate()).toBe('2027-01-04');
    date.dispatchEvent(new Event('blur'));
    expect(date.value).toBe('2027-01-04');
  });

  it('plays and pauses the clock, at the speed picked, and says only the start and the stop', async () => {
    const { el, stable, clock, router } = await openTrains();
    const play = () =>
      section(el, 'clock')!.querySelector<HTMLButtonElement>(
        '[data-testid="timeline-clock-play"]',
      )!;
    expect(play().getAttribute('aria-label')).toBe('Play the scheduled clock at ×60');
    expect(said(el)).toBe('');

    play().click();
    await stable();
    expect(clock.playing()).toBe(true);
    expect(clock.speed()).toBe(60);
    expect(play().getAttribute('aria-label')).toBe('Pause the scheduled clock');
    expect(said(el)).toBe('Scheduled clock playing at ×60');

    const fast = [...section(el, 'clock')!.querySelectorAll<HTMLButtonElement>('.speeds button')];
    expect(fast.map((b) => b.getAttribute('aria-label'))).toEqual([
      '×60, One hour of the timetable each minute',
      '×300, Five hours of the timetable each minute',
      '×900, Fifteen hours of the timetable each minute',
    ]);
    fast[1].click();
    await stable();
    expect(clock.speed()).toBe(300);
    expect(said(el)).toBe('Scheduled clock playing at ×60'); // a new speed is no new start

    clock.advance(30 * 60);
    play().click();
    await stable();
    expect(clock.playing()).toBe(false);
    expect(said(el)).toContain('Scheduled clock paused at');
    expect(said(el)).toContain('02:00');
    // The link gets the time once the clock pauses.
    expect(router.parseUrl(router.url).queryParamMap.get('ttime')).toBe('0200');
  });

  it('plays or pauses with Space on the slider, and stops when the slider is moved', async () => {
    const { el, stable, clock } = await openTrains();
    const thumb = section(el, 'clock')!.querySelector<HTMLInputElement>('#timetable-time')!;
    thumb.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }),
    );
    await stable();
    expect(clock.playing()).toBe(true);
    thumb.value = String(10 * 3600);
    thumb.dispatchEvent(new Event('input', { bubbles: true }));
    thumb.dispatchEvent(new Event('change', { bubbles: true }));
    await stable();
    expect(clock.playing()).toBe(false);
    expect(clock.timeText()).toBe('10:00');
  });

  it('Now puts the clock back to the current date and time', async () => {
    const { el, stable, clock } = await openTrains();
    const now = [...section(el, 'clock')!.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Now',
    )!;
    now.click();
    await stable();
    expect(clock.chosenDate()).toBeNull();
    expect(clock.chosenSeconds()).toBeNull();
  });

  it('shows the clock for city transit alone, on the trains’ clock', async () => {
    const { el, stable, clock, state } = await openTrains('/gods-eye?layer=none&transit=1');
    const transit = state(GodsEyeTransit);
    if (!transit.enabled()) {
      // Phase 0's stub does not follow the link yet: switch it as the transit service will.
      (transit.enabled as WritableSignal<boolean>).set(true);
    }
    clock.want();
    await stable();
    expect(bar(el)?.querySelector('.label')?.textContent?.trim()).toBe('Scheduled clock');
    expect(section(el, 'clock')?.textContent).toContain('Scheduled, not live');
  });
});
