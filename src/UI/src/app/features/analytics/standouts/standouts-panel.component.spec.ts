import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: new StandoutsData(standoutsCatalog(), links) },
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
    ).toBe('/places/XX1');
    expect(element.querySelector('[data-testid="standouts-below"]')).not.toBeNull();
    expect(element.querySelectorAll('[data-testid="standouts-table"] tbody tr').length).toBe(32);
    // Ask and point: the caution, never a verdict word.
    expect(element.textContent).toContain('a data error, a one-off, a definition, or real');
    expect(reports.at(-1)?.state).toEqual({
      indicator: 'xx-doctors/doctors',
      level: 'nuts3',
      period: '2024',
      direction: null,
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
    });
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
    expect(element.textContent).toContain(
      'the build publishes no size and wealth controls for them',
    );
    expect(element.querySelector('[data-testid="standouts-chips"]')).toBeNull();
  });

  it('says so when no links are published', async () => {
    const { element } = await open({}, null);
    expect(element.textContent).toContain('The build publishes no size and wealth controls');
  });
});
