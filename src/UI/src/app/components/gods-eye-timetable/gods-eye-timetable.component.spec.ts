import { TestBed } from '@angular/core/testing';
import { provideFakeData } from '../../testing/fake-data-source';
import { timetableCatalog } from '../../testing/test-timetable-catalog';
import { TimetableClock } from '../../services/timetable-clock.service';
import { GodsEyeTimetableComponent } from './gods-eye-timetable.component';

async function render(published = true): Promise<{ el: HTMLElement; clock: TimetableClock }> {
  TestBed.configureTestingModule({
    imports: [GodsEyeTimetableComponent],
    providers: [...provideFakeData(published ? timetableCatalog() : undefined)],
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
  return { el, clock };
}

describe('GodsEyeTimetableComponent', () => {
  it('shows the not-live chip, the date within validity, the time as text and the count', async () => {
    const { el, clock } = await render();
    expect(clock.enabled()).toBe(true);
    expect(el.textContent).toContain('Scheduled positions from the timetable, not live');
    const date = el.querySelector<HTMLInputElement>('[data-testid="timetable-date"]')!;
    expect([date.min, date.max, date.value]).toEqual(['2026-12-13', '2027-12-11', '2026-12-14']);
    expect(el.querySelector('[data-testid="timetable-time"]')?.textContent?.trim()).toBe('01:30');
    expect(el.querySelector('[data-testid="timetable-count"]')?.textContent).toContain(
      'Trains scheduled under way: 1, on the map: 1',
    );
    expect(el.textContent).toContain('Operators: Rail One, Rail Two');
  });

  it('sets the date from the picker and ignores text that is not a date', async () => {
    const { el, clock } = await render();
    const date = el.querySelector<HTMLInputElement>('[data-testid="timetable-date"]')!;
    date.value = '2027-01-04';
    date.dispatchEvent(new Event('change'));
    expect(clock.chosenDate()).toBe('2027-01-04');
    date.value = '';
    date.dispatchEvent(new Event('change'));
    expect(clock.chosenDate()).toBe('2027-01-04');
  });

  it('is absent where no timetable is published', async () => {
    const { el } = await render(false);
    expect(el.querySelector('mat-slide-toggle')).toBeNull();
  });
});
