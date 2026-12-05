import { TestBed } from '@angular/core/testing';
import { provideFakeData } from '../../testing/fake-data-source';
import { timetableCatalog } from '../../testing/test-timetable-catalog';
import { TimetableClock } from '../../services/timetable-clock.service';
import { TimetableDeparturesComponent } from './timetable-departures.component';

async function render(placeId: string, seconds: number): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [TimetableDeparturesComponent],
    providers: [...provideFakeData(timetableCatalog())],
  });
  const clock = TestBed.inject(TimetableClock);
  clock.chosenDate.set('2026-12-14');
  clock.chosenSeconds.set(seconds);
  const fixture = TestBed.createComponent(TimetableDeparturesComponent);
  fixture.componentRef.setInput('placeId', placeId);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('TimetableDeparturesComponent', () => {
  it('lists the next scheduled departures of the place with train, destination and time', async () => {
    const el = await render('XX1', 0);
    const items = Array.from(el.querySelectorAll('[data-testid="timetable-departures"] li')).map(
      (li) => li.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(items).toEqual(['01:00 R 100 → Gamma', '23:50 IR 200 → Beta']);
    expect(el.textContent).toContain('Next scheduled departures (timetable)');
    expect(el.textContent).toContain('not live');
    expect(el.textContent).not.toMatch(/delay|on time/i);
  });

  it('says when no departure is left on the date', async () => {
    const el = await render('XX1', 86_000);
    expect(el.textContent).toContain('No more scheduled departures on this date.');
  });

  it('shows nothing for a place without a station', async () => {
    const el = await render('XX', 0);
    expect(el.querySelector('section')).toBeNull();
  });
});
