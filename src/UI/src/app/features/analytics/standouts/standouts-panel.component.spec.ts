import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { throwError } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { LinksArtifact } from '../../../interfaces/links';
import { fitStandouts, furthest } from '../../../shared/analytics/standouts';
import { TEST_CONFIG } from '../../../testing/fake-data-source';
import {
  STANDOUT_IDS,
  StandoutsData,
  standoutsCatalog,
  TEST_STANDOUT_LINKS,
} from '../../../testing/test-standouts';
import { PanelUrlReport } from '../analytics-url-state';
import { StandoutsUrlState } from '../standouts-url-state';
import { StandoutsPanelComponent } from './standouts-panel.component';

interface Internals {
  indicatorGroups: () => readonly { items: readonly { value: string }[] }[];
}

async function open(
  inputs: Record<string, string>,
  links: LinksArtifact | null = TEST_STANDOUT_LINKS,
  catalog = standoutsCatalog(),
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: new StandoutsData(catalog, links) },
    ],
  });
  const fixture = TestBed.createComponent(StandoutsPanelComponent);
  const reports: PanelUrlReport<StandoutsUrlState>[] = [];
  fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  for (let i = 0; i < 5; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return {
    fixture,
    panel: fixture.componentInstance as unknown as Internals,
    reports,
    element: fixture.nativeElement as HTMLElement,
  };
}

/** The doctors' values of the test regions in 2024, as `test-standouts.ts` publishes them. */
function doctorsFit() {
  const ids = [...STANDOUT_IDS].sort();
  const at = (id: string) => Number(id.slice(2));
  return fitStandouts(
    ids,
    ids.map((id) => (at(id) === 1 ? 90 : at(id) + ((at(id) * 5) % 7))),
    [ids.map((id) => at(id) * 10), ids.map((id) => ((at(id) * 7) % STANDOUT_IDS.length) + 100)],
  )!;
}

describe('StandoutsPanelComponent (ADR-0087)', () => {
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

  it('offers observed, non-sensitive, numeric indicators outside the controls’ datasets', async () => {
    const { panel } = await open({});
    const keys = panel.indicatorGroups().flatMap((g) => g.items.map((i) => i.value));
    // Not the area either: it is in the size control's dataset.
    expect(keys).toEqual(['xx-doctors/doctors', 'xx-schools/schools', 'xx-stations/stations']);
  });

  it('leaves out the datasets of the level’s own controls, whatever they are', async () => {
    const level = TEST_STANDOUT_LINKS.levels[0];
    const links: LinksArtifact = {
      ...TEST_STANDOUT_LINKS,
      levels: [
        {
          ...level,
          controls: [
            level.controls[0],
            {
              id: 'wealth',
              indicator: { datasetId: 'xx-doctors', indicatorId: 'doctors', period: '2024' },
            },
          ],
        },
      ],
    };
    const { panel } = await open({}, links);
    const keys = panel.indicatorGroups().flatMap((g) => g.items.map((i) => i.value));
    expect(keys).toEqual(['xx-income/income', 'xx-schools/schools', 'xx-stations/stations']);
  });

  it('does not fit an indicator whose one value most places share, and says why', async () => {
    const { element } = await open({ soind: 'xx-stations/stations' });
    expect(element.querySelector('[data-testid="standouts-chips"]')).toBeNull();
    expect(element.querySelector('[data-testid="standouts-no-fit"]')?.textContent).toContain(
      'most places share one value',
    );
  });

  it('says so when an indicator has no value at a level its dataset is published at', async () => {
    const catalog = standoutsCatalog();
    const datasets = catalog.datasets.map((d) =>
      d.id === 'xx-schools'
        ? {
            ...d,
            indicators: [...d.indicators, { ...d.indicators[0], id: 'absent', name: 'Absent' }],
          }
        : d,
    );
    const { element } = await open({ soind: 'xx-schools/absent' }, TEST_STANDOUT_LINKS, {
      ...catalog,
      datasets,
    });
    expect(element.querySelector('lx-view-state')?.textContent).toContain(
      'No place has a value of this indicator at this level',
    );
  });

  it('fits in the browser: chips, controls with periods and sources, both lists and the state', async () => {
    const { element, reports } = await open({ soind: 'xx-doctors/doctors' });
    const fit = doctorsFit();
    const chips = element.querySelector('[data-testid="standouts-chips"]')?.textContent ?? '';
    expect(chips).toContain(fit.rSquared.toFixed(3));
    expect(chips).toContain('32');
    expect(chips).toContain(fit.residualSd.toFixed(2));
    const controls = element.querySelector('[data-testid="standouts-controls"]');
    expect(controls?.textContent).toContain('Size: Population density, 2024');
    expect(controls?.textContent).toContain('Wealth: Income per person, 2024');
    expect(controls?.querySelectorAll('lx-source-chip').length).toBe(2);
    const above = Array.from(
      element.querySelectorAll('[data-testid="standouts-above"] tbody th a'),
    ).map((a) => a.textContent?.trim());
    const expected = furthest(fit.places, 'above').map((p) =>
      p.id === 'XX1' ? 'North' : p.id === 'XX2' ? 'South' : `Region ${p.id.slice(2)}`,
    );
    expect(above).toEqual(expected);
    expect(above[0]).toBe('North');
    expect(
      element.querySelector('[data-testid="standouts-above"] tbody th a')?.getAttribute('href'),
    ).toBe('/places/XX1#value-xx-doctors/doctors');
    expect(element.querySelector('[data-testid="standouts-below"]')).not.toBeNull();
    expect(element.querySelectorAll('[data-testid="standouts-table"] tbody tr').length).toBe(32);
    // Ask and point: the caution, never a verdict word.
    expect(element.textContent).toContain('a data error, a one-off, a definition, or real');
    expect(reports.at(-1)?.state).toEqual({
      indicator: 'xx-doctors/doctors',
      level: 'nuts3',
      period: '2024',
      direction: null,
      place: null,
    });
    expect(reports.at(-1)?.notices).toEqual([]);
  });

  it('keeps one list with sodir and opens an earlier period', async () => {
    const { element, reports } = await open({
      soind: 'xx-doctors/doctors',
      soperiod: '2023',
      sodir: 'below',
    });
    expect(element.querySelector('[data-testid="standouts-above"]')).toBeNull();
    expect(element.querySelector('[data-testid="standouts-below"]')).not.toBeNull();
    expect(reports.at(-1)?.state).toEqual({
      indicator: 'xx-doctors/doctors',
      level: 'nuts3',
      period: '2023',
      direction: 'below',
      place: null,
    });
  });

  it('selects the place of soplace, ignores an unknown id and writes the choice back', async () => {
    const { element, reports, fixture } = await open({
      soind: 'xx-doctors/doctors',
      soplace: 'XX3',
    });
    expect(reports.at(-1)?.state.place).toBe('XX3');
    const selected = element.querySelectorAll('[data-testid="standouts-table"] tr.selected');
    expect(selected.length).toBe(1);
    expect(selected[0].querySelector('th a')?.getAttribute('href')).toBe(
      '/places/XX3#value-xx-doctors/doctors',
    );
    // The button of another place selects it; the same one again clears the selection.
    const buttons = element.querySelectorAll<HTMLButtonElement>(
      '[data-testid="standouts-table"] button.pick',
    );
    const other = Array.from(buttons).find((b) => b.getAttribute('aria-pressed') === 'false')!;
    other.click();
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    expect(reports.at(-1)?.state.place).not.toBe('XX3');
    expect(reports.at(-1)?.state.place).not.toBeNull();
  });

  it('ignores a place id that is not at the level, with no notice', async () => {
    const unknown = await open({ soind: 'xx-doctors/doctors', soplace: 'ZZ99' });
    expect(unknown.reports.at(-1)?.state.place).toBeNull();
    expect(unknown.reports.at(-1)?.notices).toEqual([]);
    expect(unknown.element.querySelector('tr.selected')).toBeNull();
  });

  it('labels the rank of an indicator with a direction as the share of places it does better than', async () => {
    const { element } = await open({ soind: 'xx-doctors/doctors' });
    const heads = Array.from(element.querySelectorAll('[data-testid="standouts-above"] thead th'))
      .map((th) => th.textContent?.trim())
      .join('|');
    expect(heads).toContain('Ranks above (% of places)');
    expect(heads).not.toContain('Rank (0');
  });

  it('heads the place column with the level name as written, not in lower case', async () => {
    const { element } = await open({ soind: 'xx-doctors/doctors' });
    const first = element.querySelector('[data-testid="standouts-above"] thead th');
    expect(first?.textContent?.trim()).toBe('Region');
  });

  it('says which parts of a link it could not use: a sensitive indicator, an unknown side', async () => {
    const { reports } = await open({ soind: 'xx-crime/crime', sodir: 'sideways' });
    const last = reports.at(-1)!;
    expect(last.state.indicator).toBe('xx-doctors/doctors');
    expect(last.state.direction).toBeNull();
    expect(last.notices.join(' ')).toContain('xx-crime/crime');
    expect(last.notices.join(' ')).toContain('sideways');
  });

  it('offers no level without controls, with the reason', async () => {
    const { element } = await open({}, { ...TEST_STANDOUT_LINKS, levels: [] });
    expect(element.textContent).toContain('no figures for their size and wealth are published');
    expect(element.querySelector('[data-testid="standouts-chips"]')).toBeNull();
  });

  it('says a links file that did not load is an error, not that none is published', async () => {
    const links = vi
      .spyOn(StandoutsData.prototype, 'links')
      .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    const { element } = await open({});
    links.mockRestore();
    expect(element.textContent).toContain('could not be loaded');
    expect(element.textContent).not.toContain('publishes no size and wealth controls');
  });

  it('says so when no links are published', async () => {
    const { element } = await open({}, null);
    expect(element.textContent).toContain('No figures for size and wealth are published');
  });
});
