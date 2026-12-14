import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GeoEntity } from '../../../interfaces/geography';
import { StandoutsArtifact } from '../../../interfaces/standouts';
import { provideFakeData } from '../../../testing/fake-data-source';
import { testPlaceFile } from '../../../testing/place-fixture';
import {
  StandoutsData,
  standoutsPlaceCatalog,
  TEST_STANDOUT_LINKS,
  TEST_STANDOUTS,
} from '../../../testing/test-standouts';
import { PlaceStandoutsComponent } from './place-standouts.component';

const NORTH: GeoEntity = { id: 'XX1', countryCode: 'XX', name: 'North', level: 'nuts3', codes: [] };
const SOUTH: GeoEntity = { id: 'XX2', countryCode: 'XX', name: 'South', level: 'nuts3', codes: [] };

async function render(
  place: GeoEntity,
  file: StandoutsArtifact | null = TEST_STANDOUTS,
): Promise<HTMLElement> {
  const catalog = standoutsPlaceCatalog();
  TestBed.configureTestingModule({
    imports: [PlaceStandoutsComponent],
    providers: [
      ...provideFakeData(catalog),
      provideRouter([]),
      {
        provide: LocatrixDataSource,
        useValue: new StandoutsData(catalog, TEST_STANDOUT_LINKS, file),
      },
    ],
  });
  const fixture = TestBed.createComponent(PlaceStandoutsComponent);
  fixture.componentRef.setInput('place', place);
  fixture.componentRef.setInput('file', testPlaceFile(place.id));
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PlaceStandoutsComponent', () => {
  it('lists each stand-out with its value from the place file, rank, expected rank, z and side', async () => {
    const el = await render(NORTH);
    const section = el.querySelector('[data-testid="place-standouts"]');
    expect(section?.querySelector('h2')?.textContent).toContain(
      'Its largest deviations for its size and wealth',
    );
    expect(section?.textContent).toContain('|z| of 2.5 or more residual standard deviations');
    const items = Array.from(el.querySelectorAll('.standout'));
    expect(items.length).toBe(2);
    // Doctors has a direction: above the fit is better; the value is the place file's 2024 value.
    expect(items[0].querySelector('.name')?.textContent).toContain('Doctors');
    expect(items[0].textContent).toContain(
      'Better than places of its size and wealth usually show',
    );
    expect(items[0].textContent).toContain('42');
    expect(items[0].textContent).toContain('100');
    expect(items[0].textContent).toContain('56');
    // A direction: the rank is the share of places it does better than; no direction: a value percentile.
    expect(items[0].textContent).toContain('Ranks above (% of places)');
    expect(items[0].textContent).not.toContain('Rank (0–100)');
    expect(items[1].textContent).toContain('Value percentile (0 = lowest)');
    expect(items[1].textContent).not.toContain('Ranks above');
    expect(items[0].textContent).toContain('+2.41');
    expect(items[0].querySelector('[data-testid="value-details"]')).not.toBeNull();
    // Schools has no direction (below, never worse) and no value in North's file (no details button).
    expect(items[1].textContent).toContain('Below what places of its size and wealth usually show');
    expect(items[1].textContent).toContain('-2.17');
    expect(items[1].textContent).toContain('–');
    expect(items[1].querySelector('[data-testid="value-details"]')).toBeNull();
    // Each names its source and opens the Analytics tab on its indicator, on the side the place is.
    expect(items[0].querySelector('lx-source-chip')).not.toBeNull();
    const open = items[0].querySelector('a.open')?.getAttribute('href') ?? '';
    expect(open).toContain('/analytics?');
    expect(open).toContain('tab=standouts');
    expect(open).toContain('soind=xx-doctors%2Fdoctors');
    expect(open).toContain('solevel=nuts3');
    expect(open).toContain('soperiod=2024');
    expect(open).toContain('sodir=above');
    expect(items[1].querySelector('a.open')?.getAttribute('href')).toContain('sodir=below');
  });

  it('names the controls with their periods and sources, and says no verdict', async () => {
    const el = await render(NORTH);
    const controls = el.querySelector('.controls')?.textContent ?? '';
    expect(controls).toContain('Size: Population density, 2024');
    expect(controls).toContain('Wealth: Income per person, 2024');
    expect(el.querySelectorAll('.controls lx-source-chip').length).toBe(2);
    const text = el.textContent ?? '';
    expect(text).toContain('a data error, a one-off, a definition, or real');
    expect(text).toContain('places, not people');
  });

  it('says when the place stands out on nothing, with the threshold', async () => {
    const el = await render(SOUTH);
    expect(el.querySelector('.standout')).toBeNull();
    expect(el.querySelector('[data-testid="place-standouts-none"]')?.textContent).toContain(
      '2.5 or more residual standard deviations',
    );
  });

  it('shows nothing where no stand-outs are published', async () => {
    const el = await render(NORTH, null);
    expect(el.querySelector('[data-testid="place-standouts"]')).toBeNull();
  });
});
