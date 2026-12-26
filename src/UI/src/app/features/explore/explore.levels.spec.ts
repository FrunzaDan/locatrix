import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { map, Observable, ReplaySubject, switchMap } from 'rxjs';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { Catalog } from '../../interfaces/catalog';
import { ObservationsArtifact } from '../../interfaces/observations';
import { ChoroplethMapComponent } from '../../shared/map/choropleth-map/choropleth-map.component';
import { IndicatorSelectComponent } from '../../shared/indicators/indicator-select/indicator-select.component';
import { provideFakeData } from '../../testing/fake-data-source';
import { IndicatorLevels } from '../../testing/indicator-levels';
import { ExploreComponent } from './explore.component';

async function open(query: string, source: IndicatorLevels = new IndicatorLevels()) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter(
        [{ path: 'explore', component: ExploreComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/explore?${query}`, ExploreComponent);
  const stable = async () => {
    for (let i = 0; i < 3; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  };
  await stable();
  const el = harness.routeNativeElement as HTMLElement;
  const find = <T>(type: new (...args: never[]) => T) =>
    harness.fixture.debugElement.query(By.directive(type)).componentInstance as T;
  return {
    el,
    stable,
    source,
    values: () => [...find(ChoroplethMapComponent).values().keys()].sort(),
    pick: async (key: string) => {
      find(IndicatorSelectComponent).valueChange.emit(key);
      await stable();
    },
    keys: () =>
      find(IndicatorSelectComponent)
        .groups()
        .flatMap((g) => g.items.map((i) => i.value)),
    level: () => new URL(TestBed.inject(Router).url, 'http://x').searchParams.get('level'),
    hint: () => el.querySelector('.level-hint')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    toggles: () =>
      [...el.querySelectorAll('.level-toggle mat-button-toggle')].map((t) => ({
        name: t.textContent?.trim(),
        on: t.classList.contains('mat-button-toggle-checked'),
        disabled: t.classList.contains('mat-button-toggle-disabled'),
      })),
  };
}

describe('Explore opens an indicator at a level where it has values', () => {
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  it('by its own levels, not its dataset’s, fetching only the boundaries it shows', async () => {
    const page = await open('dataset=xx-mixed&indicator=regional');
    expect(page.values()).toEqual(['A1', 'A2']);
    expect(page.source.boundariesAsked).toEqual(['nuts2']);
    expect(page.level()).toBe('nuts2');
    expect(page.toggles()).toEqual([
      { name: 'Area', on: true, disabled: false },
      { name: 'Province', on: false, disabled: true },
      { name: 'Parish (local)', on: false, disabled: true },
    ]);
    expect(page.hint()).toBe('This indicator has values by area only.');
    expect(page.el.querySelector('lx-link-notice [role="status"]')).toBeNull();
  });

  it('and by the finest level where it has no other', async () => {
    const page = await open('dataset=xx-mixed&indicator=local');
    expect(page.values()).toEqual(['X_1', 'X_2', 'X_3']);
    expect(page.level()).toBe('lau');
  });

  it('lists and opens a dataset published by the finest level only', async () => {
    const page = await open('dataset=xx-parish&indicator=mayor');
    expect(page.keys()).toContain('xx-parish/mayor');
    expect(page.values()).toEqual(['X_1', 'X_2', 'X_3']);
    expect(page.hint()).toBe('This dataset is published by parish (local) only.');
    expect(page.el.querySelector('lx-link-notice [role="status"]')).toBeNull();
  });

  it('does not open on such a dataset unasked', async () => {
    class ParishFirst extends IndicatorLevels {
      override catalog(): Observable<Catalog> {
        return super
          .catalog()
          .pipe(map((c) => ({ ...c, datasets: [c.datasets[1], c.datasets[0]] })));
      }
    }
    const page = await open('', new ParishFirst());
    expect(page.keys()[0]).toBe('xx-parish/mayor');
    expect(page.values()).toEqual(['P1', 'P2', 'P3']);
  });

  it('takes each indicator’s own default when another is picked, not the level the page wrote', async () => {
    const page = await open('dataset=xx-mixed&indicator=everywhere');
    expect(page.level()).toBe('nuts3');
    await page.pick('xx-mixed/regional');
    expect(page.values()).toEqual(['A1', 'A2']);
    await page.pick('xx-mixed/local');
    expect(page.level()).toBe('lau');
    await page.pick('xx-mixed/everywhere');
    expect(page.level()).toBe('nuts3');
    expect(page.values()).toEqual(['P1', 'P2', 'P3']);
  });

  it('keeps an empty level the link asks for, says so and leads to one with values', async () => {
    const page = await open('dataset=xx-mixed&indicator=regional&level=nuts3&period=2024');
    expect(page.level()).toBe('nuts3');
    expect(page.values()).toEqual([]);
    expect(page.hint()).toContain(
      'Regional share has no values by province; it has values by area.',
    );
    // Said once: the period is not blamed for the level.
    expect(page.el.querySelector('lx-link-notice [role="status"]')).toBeNull();
    const button = page.el.querySelector<HTMLButtonElement>('.level-hint button')!;
    expect(button.textContent?.trim()).toBe('Show by area');
    button.click();
    await page.stable();
    expect(page.level()).toBe('nuts2');
    expect(page.values()).toEqual(['A1', 'A2']);
    expect(page.hint()).toBe('This indicator has values by area only.');
  });

  it('keeps the level chosen with the switch when another indicator is picked', async () => {
    const page = await open('dataset=xx-mixed&indicator=everywhere');
    const area = [...page.el.querySelectorAll<HTMLButtonElement>('.level-toggle button')][0];
    area.click();
    await page.stable();
    expect(page.values()).toEqual(['A1', 'A2']);
    await page.pick('xx-mixed/regional');
    await page.pick('xx-mixed/everywhere');
    expect(page.level()).toBe('nuts2');
  });

  it('asks for no boundaries while the indicator’s levels load', async () => {
    const loaded = new ReplaySubject<void>(1);
    class Slow extends IndicatorLevels {
      override observations(datasetId: string): Observable<ObservationsArtifact> {
        return loaded.pipe(switchMap(() => super.observations(datasetId)));
      }
    }
    const source = new Slow();
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideRouter(
          [{ path: 'explore', component: ExploreComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/explore?dataset=xx-mixed&indicator=regional', ExploreComponent);
    const settle = async () => {
      for (let i = 0; i < 4; i++) {
        await new Promise((resolve) => setTimeout(resolve));
        harness.detectChanges();
      }
    };
    await settle();
    expect(source.boundariesAsked).toEqual([]);
    loaded.next();
    await settle();
    expect(source.boundariesAsked).toEqual(['nuts2']);
  });
});
