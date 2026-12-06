import { TestBed } from '@angular/core/testing';
import { provideFakeData } from '../../../../testing/fake-data-source';
import { timetableCatalog } from '../../../../testing/test-timetable-catalog';
import { TimetableClock } from '../timetable-clock.service';
import { TimetableDeparturesComponent } from './timetable-departures.component';

async function render(
  placeId: string,
  seconds: number,
  press = true,
  date = '2026-12-14',
): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [TimetableDeparturesComponent],
    providers: [...provideFakeData(timetableCatalog())],
  });
  const clock = TestBed.inject(TimetableClock);
  clock.chosenDate.set(date);
  clock.chosenSeconds.set(seconds);
  const fixture = TestBed.createComponent(TimetableDeparturesComponent);
  fixture.componentRef.setInput('placeId', placeId);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  if (press) {
    el.querySelector<HTMLButtonElement>('[data-testid="timetable-show-departures"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return el;
}

describe('TimetableDeparturesComponent', () => {
  it('lists the next scheduled departures of the place with train, destination and time', async () => {
    const el = await render('XX1', 0);
    const items = Array.from(el.querySelectorAll('[data-testid="timetable-departures"] li')).map(
      (li) => li.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(items.slice(0, 2)).toEqual(['01:00 R 100 → Gamma', '23:50 IR 200 → Beta']);
    // Only two leave on Monday: the third is Tuesday's first, with its date.
    expect(items[2]).toMatch(/^01:00 R 100 → Gamma\s*· 15 Dec 2026$/);
    expect(el.textContent).toContain('Next scheduled departures (timetable)');
    expect(el.textContent).toContain('not live');
    expect(el.textContent).not.toMatch(/delay|on time/i);
  });

  it('after the last train of the day lists the next days first departures with their date', async () => {
    const el = await render('XX1', 86_000);
    const items = Array.from(el.querySelectorAll('[data-testid="timetable-departures"] li')).map(
      (li) => li.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );
    expect(items.length).toBe(3);
    expect(items[0]).toMatch(/^01:00 R 100 → Gamma\s*· /);
    expect(items[0]).toContain('15');
    expect(el.querySelectorAll('[data-testid="timetable-departure-date"]').length).toBe(3);
  });

  it('says when the timetable has no departure left', async () => {
    const el = await render('XX1', 86_000, true, '2027-12-11');
    expect(el.textContent).toContain('No more scheduled departures in the timetable.');
  });

  it('loads nothing before the button, and says so for a place without a station after it', async () => {
    const closed = await render('XX1', 0, false);
    expect(closed.querySelector('[data-testid="timetable-departures"]')).toBeNull();
    expect(TestBed.inject(TimetableClock).timetable()).toBeNull();
    expect(closed.querySelector('[data-testid="timetable-show-departures"]')).not.toBeNull();
    expect(closed.textContent).toContain('Only places with a railway station have departures');
    TestBed.resetTestingModule();
    const el = await render('XX', 0);
    expect(el.textContent).toContain('No station of this place is in the timetable.');
    expect(el.textContent).toContain('no train leaves from here');
  });
});
