import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideFakeData } from '../../../testing/fake-data-source';
import { timetableCatalog } from '../../../testing/test-timetable-catalog';
import { TimetableClock } from './timetable-clock.service';
import { GodsEyeTimetableComponent } from './gods-eye-timetable.component';

async function render(
  published = true,
  tracks = false,
): Promise<{
  el: HTMLElement;
  clock: TimetableClock;
  fixture: ComponentFixture<GodsEyeTimetableComponent>;
}> {
  TestBed.configureTestingModule({
    imports: [GodsEyeTimetableComponent],
    providers: [...provideFakeData(published ? timetableCatalog(tracks) : undefined)],
  });
  const clock = TestBed.inject(TimetableClock);
  const fixture = TestBed.createComponent(GodsEyeTimetableComponent);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  el.querySelector<HTMLButtonElement>('mat-slide-toggle button')?.click();
  clock.chosenDate.set('2026-12-14');
  clock.chosenSeconds.set(5400);
  await fixture.whenStable();
  fixture.detectChanges();
  return { el, clock, fixture };
}

describe('GodsEyeTimetableComponent', () => {
  it('shows the not-live chip, the validity, the date and time shown and the count', async () => {
    const { el, clock } = await render();
    expect(clock.enabled()).toBe(true);
    expect(el.textContent).toContain('Scheduled positions from the timetable, not live');
    expect(el.textContent).toContain('valid 13 Dec 2026 – 11 Dec 2027');
    const when = el.querySelector('[data-testid="timetable-when"]')?.textContent ?? '';
    expect(when).toContain('Shown at 14 Dec 2026, 01:30');
    expect(el.querySelector('[data-testid="timetable-count"]')?.textContent).toContain(
      'Trains under way by the timetable: 1, on the map: 1',
    );
    expect(el.textContent).toContain('Operators: Rail One, Rail Two');
  });

  it('leaves the date, the time slider and Now to the timeline bar (wave B)', async () => {
    const { el } = await render();
    expect(el.querySelector('[data-testid="timetable-date"]')).toBeNull();
    expect(el.querySelector('mat-slider')).toBeNull();
    expect(el.querySelector('button:not([role="switch"])')).toBeNull();
  });

  it('keeps the count quiet while the clock plays', async () => {
    const { el, clock, fixture } = await render();
    const count = () => el.querySelector('[data-testid="timetable-count"]')!;
    expect(count().getAttribute('aria-live')).toBe('polite');
    clock.play(60);
    fixture.detectChanges();
    expect(count().getAttribute('aria-live')).toBe('off');
    clock.pause();
    fixture.detectChanges();
    expect(count().getAttribute('aria-live')).toBe('polite');
  });

  it('says what the dashed line is and credits the tracks only once they are loaded', async () => {
    const straight = (await render()).el;
    expect(straight.textContent).toContain('Straight line between its two stops, not the track');
    expect(straight.textContent).not.toContain('Track mappers');
    TestBed.resetTestingModule();
    const { el } = await render(true, true);
    expect(el.textContent).toContain('as mapped in OpenStreetMap');
    expect(el.textContent).not.toContain('not the track');
    expect(el.querySelector('lx-source-attribution')?.textContent).toContain('© Track mappers');
  });

  it('is absent where no timetable is published', async () => {
    const { el } = await render(false);
    expect(el.querySelector('mat-slide-toggle')).toBeNull();
  });
});
