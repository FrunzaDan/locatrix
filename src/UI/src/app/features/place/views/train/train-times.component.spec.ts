import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { WrittenView } from '../../../../core/stores/country-content';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceArtifact } from '../../../../interfaces/place';
import { TimetableArtifact, TimetableTrain } from '../../../../interfaces/timetable';
import { provideFakeData } from '../../../../testing/fake-data-source';
import { TEST_TIMETABLE } from '../../../../testing/test-timetable';
import { timetableCatalog } from '../../../../testing/test-timetable-catalog';
import { PlaceTrainComponent } from './place-train.component';
import { TrainTimesComponent } from './train-times.component';
import { trainSettings } from './train-to-work';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};
// The fake catalog's one indicator stands for the jobs figure: 100 in North, 200 in South.
const refs = [{ datasetId: 'xx-population', indicatorId: 'population' }];
const VIEW: WrittenView = {
  text: () => '',
  figures: [
    { id: 'stations', refs, number: 1, label: null, text: (k) => (k === 'note' ? 'Halts.' : '') },
    { id: 'jobs', refs, number: 150, label: null, text: () => '' },
    { id: 'jobs-more', refs, number: 50, label: null, text: () => '' },
    { id: 'there', refs, from: 6, to: 9, number: 90, label: null, text: () => '' },
    { id: 'back', refs, from: 14, to: 20, number: 90, label: null, text: () => '' },
  ],
};
const ride = (from: string, to: string, departure: number, days = 127): TimetableTrain => ({
  operator: 'Rail One',
  number: `${from}${departure}`,
  category: 'R',
  calendars: [{ from: '2026-12-13', to: '2027-12-11', days }],
  stops: [
    { station: from, departure },
    { station: to, arrival: departure + 3000 },
  ],
});
const H = 3600;
const TIMETABLE: TimetableArtifact = {
  ...TEST_TIMETABLE,
  trains: [
    ride('1', '2', 6 * H),
    // Eight trains back on weekdays, none at the weekend.
    ...Array.from({ length: 8 }, (_, i) => ride('2', '1', 14 * H + i * 600, 31)),
  ],
};

async function render(timetable: TimetableArtifact | null = TIMETABLE) {
  TestBed.configureTestingModule({
    imports: [TrainTimesComponent],
    providers: [provideRouter([]), ...provideFakeData(timetableCatalog())],
  });
  vi.spyOn(TestBed.inject(ContentStore), 'view').mockReturnValue(VIEW);
  vi.spyOn(TestBed.inject(LocatrixDataSource), 'timetable').mockReturnValue(
    timetable ? of(timetable) : throwError(() => new Error('gone')),
  );
  const fixture = TestBed.createComponent(TrainTimesComponent);
  fixture.componentRef.setInput('place', NORTH);
  fixture.componentRef.setInput('settings', trainSettings(VIEW));
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}
const words = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();

describe('TrainTimesComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T10:00:00Z') });
  });
  afterEach(() => vi.useRealTimers());

  it('lists the trains there and back of the next working day, with the jobs value and the stations', async () => {
    const { el } = await render();
    expect(words(el.querySelector('caption'))).toBe('Direct trains on Wednesday, 23 December 2026');
    const row = el.querySelector('[data-place="XX2"]')!;
    expect(words(row.querySelector('th'))).toMatch(/^South 200 people/);
    expect(row.querySelector('a')!.getAttribute('href')).toBe('/places/XX2');
    expect(words(row.querySelector('[data-way="there"]'))).toBe('Alpha → Beta06:00 → 06:50');
    expect(el.querySelector('[data-testid="train-validity"]')!.textContent).toContain('2026-2027');
    // Beta's position is marked as unsure in the timetable.
    expect(el.querySelector('[data-testid="train-unsure"]')!.textContent).toContain('Beta');
    expect(el.textContent).toContain('Halts.');
  });

  it('shortens a long list until the reader asks for all', async () => {
    const { el, fixture } = await render();
    const back = () => el.querySelectorAll('[data-way="back"] li').length;
    expect(back()).toBe(6);
    expect(words(el.querySelector('[data-way="back"]'))).toContain('and 2 more trains');
    el.querySelector<HTMLElement>('[data-testid="train-show-all"]')!.click();
    await fixture.whenStable();
    expect(back()).toBe(8);
    // Another place starts short again.
    fixture.componentRef.setInput('place', { ...NORTH, id: 'XX2' });
    await fixture.whenStable();
    fixture.componentRef.setInput('place', NORTH);
    await fixture.whenStable();
    expect(back()).toBe(6);
  });

  it('follows the day the reader chooses, and ignores one outside the timetable', async () => {
    const { el, fixture } = await render();
    const input = el.querySelector<HTMLInputElement>('[data-testid="train-day"]')!;
    const choose = async (day: string) => {
      input.value = day;
      input.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    await choose('2026-12-26');
    expect(el.querySelector('table')).toBeNull();
    expect(words(el.querySelector('[data-testid="train-none"]'))).toContain(
      'Saturday, 26 December 2026',
    );
    expect(words(el.querySelector('[data-testid="train-no-back"]'))).toContain('20:00: South.');
    await choose('0202-12-23');
    expect(el.querySelector('[data-testid="train-none"]')!.textContent).toContain('26 December');
    input.dispatchEvent(new Event('blur'));
    expect(input.value).toBe('2026-12-26');
  });

  it('says when the timetable does not cover today', async () => {
    vi.setSystemTime(new Date('2028-02-01T10:00:00Z'));
    const { el } = await render();
    expect(el.querySelector('[data-testid="train-outside"]')).not.toBeNull();
    expect(words(el.querySelector('caption'))).toContain('10 December 2027');
  });

  it('shows an error when the timetable cannot be read', async () => {
    const { el } = await render(null);
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('could not be loaded');
  });
});

describe('PlaceTrainComponent', () => {
  async function card(view: WrittenView | undefined) {
    TestBed.configureTestingModule({
      imports: [PlaceTrainComponent],
      providers: [provideRouter([]), ...provideFakeData(timetableCatalog())],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    vi.spyOn(TestBed.inject(ContentStore), 'view').mockReturnValue(view);
    const timetable = vi.spyOn(TestBed.inject(LocatrixDataSource), 'timetable');
    const fixture = TestBed.createComponent(PlaceTrainComponent);
    fixture.componentRef.setInput('place', NORTH);
    fixture.componentRef.setInput('file', { datasets: [] } as unknown as PlaceArtifact);
    await fixture.whenStable();
    return { el: fixture.nativeElement as HTMLElement, timetable };
  }

  it('asks for no timetable before it is on screen', async () => {
    const { el, timetable } = await card(VIEW);
    expect(el.querySelector('h2')!.textContent).toContain('By train to work');
    expect(el.querySelector('lx-train-times')).toBeNull();
    expect(timetable).not.toHaveBeenCalled();
  });

  it('is nothing where the country does not fill the view', async () => {
    expect((await card(undefined)).el.querySelector('section')).toBeNull();
  });
});
