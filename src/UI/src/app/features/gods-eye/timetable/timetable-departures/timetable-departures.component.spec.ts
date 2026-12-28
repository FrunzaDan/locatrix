import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { TimetableStopsArtifact } from '../../../../interfaces/timetable-stops';
import { FakeDataSource, provideFakeData } from '../../../../testing/fake-data-source';
import { timetableCatalog } from '../../../../testing/test-timetable-catalog';
import { TimetableClock } from '../timetable-clock.service';
import { TimetableDeparturesComponent } from './timetable-departures.component';

/**
 * The stop index of the fake country: a rail station placed in North (XX1), and so counted in the country and in a
 * region (XX01) the app links to no place; South (XX2) has none.
 */
const STOPS: TimetableStopsArtifact = {
  schemaVersion: 5,
  version: '20261214-0123abcd',
  countryCode: 'XX',
  levels: [
    { level: 'nuts3', places: [{ id: 'XX1', rail: 1, transit: 0 }] },
    { level: 'nuts2', places: [{ id: 'XX01', rail: 1, transit: 0 }] },
    { level: 'country', places: [{ id: 'XX', rail: 1, transit: 0 }] },
  ],
  credits: { attribution: '', sources: [], contents: [], disclaimer: '' },
};

class StopsDataSource extends FakeDataSource {
  override timetableStops(): Observable<TimetableStopsArtifact> {
    return of(STOPS);
  }
}

async function render(
  placeId: string,
  seconds: number,
  press = true,
  date = '2026-12-14',
  stops = false,
): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [TimetableDeparturesComponent],
    providers: [
      ...provideFakeData(timetableCatalog()),
      ...(stops
        ? [{ provide: LocatrixDataSource, useValue: new StopsDataSource(timetableCatalog()) }]
        : []),
    ],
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
    expect(items.slice(0, 2)).toEqual([
      '01:00 R 100 → Gamma Rail One · next stops: Beta, Gamma',
      '23:50 IR 200 → Beta Rail Two',
    ]);
    // Only two leave on Monday: the third is Tuesday's first, with its date.
    expect(items[2]).toMatch(/^01:00 R 100 → Gamma 15 Dec 2026 · Rail One/);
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
    expect(items[0]).toMatch(/^01:00 R 100 → Gamma 15 Dec 2026 · /);
    expect(items.every((text) => text.includes(' Dec 2026'))).toBe(true);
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
    const el = await render('XX9', 0);
    expect(el.textContent).toContain('No station of this place is in the timetable.');
    expect(el.textContent).toContain('no train leaves from here');
  });

  it('keeps focus in the section when the button goes: on its heading', async () => {
    const el = await render('XX1', 0, false);
    document.body.append(el);
    el.querySelector<HTMLButtonElement>('[data-testid="timetable-show-departures"]')!.click();
    expect(document.activeElement?.id).toBe('timetable-departures-title');
    el.remove();
  });

  it('lists for a place above the stations those of the places inside it', async () => {
    const el = await render('XX', 0);
    const items = Array.from(el.querySelectorAll('[data-testid="timetable-departures"] li')).map(
      (li) => li.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );
    expect(items.length).toBe(3);
    // Two stations: each departure names its own.
    expect(items[0]).toContain('Alpha · Rail One');
  });

  it('offers departures only where the stop index counts a rail station', async () => {
    const north = await render('XX1', 0, false, '2026-12-14', true);
    expect(north.querySelector('[data-testid="timetable-show-departures"]')).not.toBeNull();
    TestBed.resetTestingModule();
    const country = await render('XX', 0, false, '2026-12-14', true);
    expect(country.querySelector('[data-testid="timetable-show-departures"]')).not.toBeNull();
    TestBed.resetTestingModule();
    const south = await render('XX2', 0, false, '2026-12-14', true);
    expect(south.querySelector('.departures')).toBeNull();
    expect(south.textContent).not.toContain('Next scheduled departures');
  });

  it('gives a region no button though the index counts its stations: the list could find none', async () => {
    const region = await render('XX01', 0, false, '2026-12-14', true);
    expect(region.querySelector('.departures')).toBeNull();
  });

  it('offers departures everywhere, quietly, when the stop index cannot be loaded', async () => {
    const errors = vi.spyOn(console, 'error');
    // The fake data source publishes no stop index: its request fails.
    const south = await render('XX2', 0, false, '2026-12-14');
    expect(south.querySelector('[data-testid="timetable-show-departures"]')).not.toBeNull();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('starts from the current time when it is opened, and again for the next place', async () => {
    TestBed.configureTestingModule({
      imports: [TimetableDeparturesComponent],
      providers: [...provideFakeData(timetableCatalog())],
    });
    const clock = TestBed.inject(TimetableClock);
    const old = new Date('2026-12-14T06:00:00Z');
    clock.now.set(old);
    const fixture = TestBed.createComponent(TimetableDeparturesComponent);
    fixture.componentRef.setInput('placeId', 'XX1');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(clock.now()).toBe(old);
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="timetable-show-departures"]')!
      .click();
    await fixture.whenStable();
    expect(clock.now()).not.toBe(old);
    // The file is here now: the next place lists its trains at once.
    clock.now.set(old);
    fixture.componentRef.setInput('placeId', 'XX2');
    await fixture.whenStable();
    expect(clock.now()).not.toBe(old);
  });
});
