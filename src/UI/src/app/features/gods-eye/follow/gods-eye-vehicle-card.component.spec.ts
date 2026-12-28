import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FakeDataSource, provideFakeData } from '../../../testing/fake-data-source';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyeTrainDay } from '../timetable/train-day/gods-eye-train-day.service';
import { TIMETABLE_TRAINS_LAYER, TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';

/** City transit off: these specs follow trains (the transit service has its own specs). */
const NO_TRANSIT = { vehicles: () => [], vehicle: () => null, layers: () => [] };
import { GodsEyeFollow } from './gods-eye-follow.service';
import { GodsEyeVehicleCardComponent } from './gods-eye-vehicle-card.component';

describe('GodsEyeVehicleCardComponent', () => {
  async function open(tracks = false) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(timetableCatalog(tracks)),
        provideRouter([]),
        GodsEyeFollow,
        { provide: GodsEyeTransit, useValue: NO_TRANSIT },
        { provide: GodsEyeCamera, useValue: { map: () => undefined } },
        { provide: GodsEyeLevels, useValue: { currentView: signal(null) } },
        { provide: GodsEyePanels, useValue: { narrow: signal(false) } },
        { provide: GodsEyeTrainDay, useValue: { byHour: () => false, speedShown: () => 60 } },
      ],
    });
    const clock = TestBed.inject(TimetableClock);
    clock.setEnabled(true);
    clock.chosenDate.set('2026-12-14');
    clock.chosenSeconds.set(5400);
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
    TestBed.tick();
    const follow = TestBed.inject(GodsEyeFollow);
    follow.select({ layerId: TIMETABLE_TRAINS_LAYER, featureId: 'Rail One|100|2026-12-14' });
    const fixture = TestBed.createComponent(GodsEyeVehicleCardComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, clock, follow };
  }

  it('says where the timetable puts the train, its next stop, stops and "not live"', async () => {
    const { el } = await open();
    expect(el.querySelector('h2')?.textContent).toContain('R 100');
    expect(el.textContent).toContain('Scheduled, not live');
    expect(el.querySelector('[data-testid="vehicle-where"]')?.textContent).toContain(
      'Between Alpha and Beta',
    );
    expect(el.querySelector('[data-testid="vehicle-next"]')?.textContent).toContain('Beta, 02:00');
    const stops = [...el.querySelectorAll('li')].map((li) =>
      li.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(stops).toEqual(['Alpha (passed)01:00', 'Beta 02:00', 'Gamma 02:30']);
    expect(el.querySelectorAll('li.passed').length).toBe(1);
  });

  it('marks the train on its line of stops where the map has it, and nowhere when it does not run', async () => {
    const { fixture, el, clock } = await open();
    const mark = () => el.querySelector<HTMLElement>('li .mark');
    // Half way from Alpha to Beta.
    expect(mark()?.closest('li')?.textContent).toContain('Alpha');
    expect(mark()?.style.transform).toBe('translateY(50%)');
    expect(mark()?.getAttribute('aria-hidden')).toBe('true');
    // Standing at Beta: on the stop itself.
    clock.chosenSeconds.set(7230);
    TestBed.tick();
    fixture.detectChanges();
    expect(mark()?.closest('li')?.textContent).toContain('Beta');
    expect(mark()?.style.transform).toBe('translateY(0%)');
    // The next stop has no position: the map does not draw the train, nor does the line.
    clock.chosenSeconds.set(8000);
    TestBed.tick();
    fixture.detectChanges();
    expect(mark()).toBeNull();
    clock.chosenSeconds.set(80000);
    TestBed.tick();
    fixture.detectChanges();
    expect(mark()).toBeNull();
  });

  it('says what a position on the railway is and credits the tracks', async () => {
    const straight = (await open()).el.textContent;
    expect(straight).toContain('the position is on a straight line between two stops');
    expect(straight).not.toContain('Track mappers');
    TestBed.resetTestingModule();
    const { fixture, el, clock } = await open(true);
    expect(el.textContent).toContain('on the railway line as mapped in OpenStreetMap');
    expect(el.textContent).toContain('© Track mappers');
    const mark = () => el.querySelector<HTMLElement>('li .mark');
    expect(mark()?.style.transform).toBe('translateY(50%)');
    // Standing at Beta, where the track ends some metres from the station's own position.
    clock.chosenSeconds.set(7230);
    TestBed.tick();
    fixture.detectChanges();
    expect(mark()?.closest('li')?.textContent).toContain('Beta');
    expect(el.querySelector('[data-testid="vehicle-where"]')?.textContent).toContain('At Beta');
  });

  it('toggles Follow with aria-pressed and closes', async () => {
    const { fixture, el, follow } = await open();
    const toggle = el.querySelector<HTMLButtonElement>('button.follow')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(follow.following()).toBe(true);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    el.querySelector<HTMLButtonElement>('header button')!.click();
    expect(follow.selected()).toBeNull();
  });

  it('shows "Not running at this time" with Follow disabled when the clock leaves the run', async () => {
    const { fixture, el, clock } = await open();
    clock.chosenSeconds.set(80000);
    TestBed.tick();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="vehicle-where"]')?.textContent).toContain(
      'Not running at this time',
    );
    expect(el.querySelector<HTMLButtonElement>('button.follow')!.disabled).toBe(true);
    expect(el.querySelector('header button')).not.toBeNull();
  });

  describe('in the page', () => {
    const URL = '/gods-eye?trains=1&tdate=2026-12-14&ttime=0130';
    const REF = { layerId: TIMETABLE_TRAINS_LAYER, featureId: 'Rail One|100|2026-12-14' };

    async function openPage() {
      const page = await openGodsEye(URL, new FakeDataSource(timetableCatalog()));
      const stable = async () => {
        for (let i = 0; i < 3; i++) {
          await page.stable();
        }
      };
      await stable();
      page.state(GodsEyeFollow).select(REF);
      await stable();
      const card = page.el.querySelector<HTMLElement>('lx-gods-eye-vehicle-card')!;
      const play = () => card.querySelector<HTMLButtonElement>('[data-testid="vehicle-play"]');
      return { ...page, stable, card, play };
    }

    afterEach(() => {
      vi.unstubAllGlobals();
      sessionStorage.clear();
    });

    it('plays and pauses the clock on a narrow screen, where the card hides the timeline', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        media: query,
        matches: query === '(max-width: 960px)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      const { state, stable, play } = await openPage();
      const clock = state(TimetableClock);
      state(GodsEyeTrainDay).clockSpeed.set(300);
      await stable();
      expect(play()?.getAttribute('aria-label')).toBe('Play the scheduled clock at ×300');
      play()!.click();
      await stable();
      expect([clock.playing(), clock.speed()]).toEqual([true, 300]);
      expect(play()?.getAttribute('aria-label')).toBe('Pause the scheduled clock');
      play()!.click();
      await stable();
      expect(clock.playing()).toBe(false);
    });

    it('leaves the clock to the timeline on a wide one, and the focus to the map when closed', async () => {
      const { el, stable, card, play } = await openPage();
      expect(play()).toBeNull();
      document.body.append(el);
      const canvas = document.createElement('canvas');
      canvas.tabIndex = 0;
      el.querySelector('lx-choropleth-map')!.append(canvas);
      const close = card.querySelector<HTMLElement>('header button')!;
      close.focus();
      close.click();
      await stable();
      expect(document.activeElement).toBe(canvas);
      el.remove();
    });
  });
});
