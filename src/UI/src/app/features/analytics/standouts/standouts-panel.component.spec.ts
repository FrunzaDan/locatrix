import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { StandoutsExample } from '../../../interfaces/content';
import { GeographyArtifact } from '../../../interfaces/geography';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { StandoutsArtifact } from '../../../interfaces/standouts';
import { fitStandouts, furthest } from '../../../shared/analytics/standouts';
import { TEST_CONFIG, TEST_EXAMPLES } from '../../../testing/fake-data-source';
import {
  STANDOUT_IDS,
  StandoutsData,
  standoutsCatalog,
  TEST_STANDOUT_LINKS,
  TEST_STANDOUTS,
} from '../../../testing/test-standouts';
import { PanelUrlReport } from '../analytics-url-state';
import { StandoutsUrlState } from '../standouts-url-state';
import { StandoutsPanelComponent } from './standouts-panel.component';

interface Internals {
  indicatorGroups: () => readonly { items: readonly { value: string }[] }[];
}

async function open(
  inputs: Record<string, string>,
  file: StandoutsArtifact | null = TEST_STANDOUTS,
  catalog = standoutsCatalog(),
  standouts?: readonly StandoutsExample[],
  source = new StandoutsData(catalog, TEST_STANDOUT_LINKS, file),
) {
  source.examplesValue = { ...TEST_EXAMPLES, standouts };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: source },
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

/** 120 regions: more than the table draws at once. */
const LONG_IDS = Array.from({ length: 120 }, (_, i) => `XX${i + 1}`);
class LongStandoutsData extends StandoutsData {
  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        ...LONG_IDS.map((id) => ({
          id,
          countryCode,
          name: `Region ${id}`,
          level: 'nuts3' as const,
          parentId: 'XX',
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const id = datasetId.replace(/^xx-/, '');
    const value = (i: number, period: string) =>
      id === 'density'
        ? i * 10
        : id === 'income'
          ? (i * 7) % 121
          : ((i * 37) % 113) + (period === '2023' ? i : 0);
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: ['2023', '2024'].flatMap((period) =>
        LONG_IDS.map((geo, i) => [id, geo, period, value(i + 1, period)] as const),
      ),
    });
  }
}

/** Opens (or closes) the table under the results, as a click on its summary does. */
async function toggleTable(
  { fixture, element }: { fixture: ComponentFixture<unknown>; element: HTMLElement },
  open = true,
): Promise<void> {
  const details = element.querySelector<HTMLDetailsElement>('details.all')!;
  details.open = open;
  details.dispatchEvent(new Event('toggle'));
  await fixture.whenStable();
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
    expect(keys).toEqual([
      'xx-doctors/doctors',
      'xx-schools/schools',
      'xx-ageing/ageing',
      'xx-stations/stations',
    ]);
  });

  it('leaves out the datasets of the level’s own controls, whatever they are', async () => {
    const { panel } = await open(
      {},
      {
        ...TEST_STANDOUTS,
        controls: [
          TEST_STANDOUTS.controls[0],
          {
            id: 'wealth',
            indicator: { datasetId: 'xx-doctors', indicatorId: 'doctors', period: '2024' },
          },
        ],
      },
    );
    const keys = panel.indicatorGroups().flatMap((g) => g.items.map((i) => i.value));
    expect(keys).toEqual([
      'xx-income/income',
      'xx-schools/schools',
      'xx-ageing/ageing',
      'xx-stations/stations',
    ]);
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
    const { element } = await open({ soind: 'xx-schools/absent' }, TEST_STANDOUTS, {
      ...catalog,
      datasets,
    });
    expect(element.querySelector('lx-view-state')?.textContent).toContain(
      'No place has a value of this indicator at this level',
    );
  });

  it('fits in the browser: chips, controls with periods and sources, both lists and the state', async () => {
    const view = await open({ soind: 'xx-doctors/doctors' });
    await toggleTable(view);
    const { element, reports } = view;
    const fit = doctorsFit();
    const chips = element.querySelector('[data-testid="standouts-chips"]')?.textContent ?? '';
    expect(chips).toContain(fit.rSquared.toFixed(3));
    expect(chips).toContain('32');
    expect(chips).toContain(fit.residualSd.toFixed(2));
    const controls = element.querySelector('[data-testid="standouts-controls"]');
    expect(controls?.textContent).toContain('Size: Population density, 2024');
    expect(controls?.textContent).toContain('Wealth: Income per person, 2024');
    expect(controls?.querySelectorAll('lx-source-chip').length).toBe(2);
    // The links hold the age equal too; the published stand-outs, and so the tab, do not.
    expect(TEST_STANDOUT_LINKS.levels[0].controls.map((c) => c.id)).toContain('age');
    expect(controls?.textContent).not.toContain('Ageing index');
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
    const view = await open({
      soind: 'xx-doctors/doctors',
      soplace: 'XX3',
    });
    await toggleTable(view);
    const { element, reports, fixture } = view;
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

  describe('with more places than the table draws at once', () => {
    interface Rows {
      rows: () => readonly { id: string }[];
    }
    const openLong = (inputs: Record<string, string> = {}) =>
      open(
        { soind: 'xx-doctors/doctors', ...inputs },
        TEST_STANDOUTS,
        standoutsCatalog(),
        undefined,
        new LongStandoutsData(),
      );
    const table = (el: HTMLElement) => el.querySelector('[data-testid="standouts-table"]');
    const idsOf = (el: HTMLElement) =>
      [...(table(el)?.querySelectorAll('tbody th a') ?? [])].map(
        (a) => /XX\d+/.exec(a.getAttribute('href')!)![0],
      );
    const more = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('details.all lx-more-rows button');

    it('draws nothing while closed, the furthest 50 once opened, and more on request', async () => {
      const view = await openLong();
      const { element, fixture, panel } = view;
      const all = (panel as unknown as Rows).rows().map((r) => r.id);
      expect(all).toHaveLength(120);
      expect(table(element)).toBeNull();

      await toggleTable(view);
      expect(idsOf(element)).toEqual(all.slice(0, 50));
      more(element)!.click();
      await fixture.whenStable();
      expect(idsOf(element)).toEqual(all.slice(0, 100));
      more(element)!.click();
      await fixture.whenStable();
      expect(idsOf(element)).toEqual(all);
      expect(more(element)).toBeNull();
    });

    it('draws the selected place’s row too, and keeps it when its button clears the selection', async () => {
      const view = await openLong();
      const { element, fixture, panel, reports } = view;
      const all = (panel as unknown as Rows).rows().map((r) => r.id);
      await toggleTable(view);
      fixture.componentRef.setInput('soplace', all[90]);
      await fixture.whenStable();
      expect(idsOf(element)).toEqual([...all.slice(0, 50), all[90]]);
      const row = () => table(element)!.querySelector('tbody tr:last-child')!;
      expect(row().classList).toContain('selected');

      row().querySelector<HTMLButtonElement>('button.pick')!.click();
      await fixture.whenStable();
      expect(reports.at(-1)?.state.place).toBeNull();
      expect(idsOf(element)).toEqual([...all.slice(0, 50), all[90]]);
      expect(row().classList).not.toContain('selected');

      // Drawn once, in its own place, when the rows reach it.
      more(element)!.click();
      await fixture.whenStable();
      expect(idsOf(element)).toEqual(all.slice(0, 100));
    });

    it('goes back to 50 rows, closed, when the values change', async () => {
      const view = await openLong();
      const { element, fixture } = view;
      await toggleTable(view);
      more(element)!.click();
      await fixture.whenStable();
      expect(idsOf(element)).toHaveLength(100);
      fixture.componentRef.setInput('soperiod', '2023');
      for (let i = 0; i < 4; i++) {
        await fixture.whenStable();
      }
      await toggleTable(view);
      expect(idsOf(element)).toHaveLength(50);
    });

    it('downloads every place, whatever is drawn', async () => {
      const view = await openLong();
      const blobs: Blob[] = [];
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        blobs.push(blob as Blob);
        return 'blob:test';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      try {
        view.element.querySelector<HTMLButtonElement>('details.all .table-head button')!.click();
        const lines = (await blobs[0].text()).split('\r\n');
        expect(lines.filter((l) => l.startsWith('XX'))).toHaveLength(120);
      } finally {
        vi.restoreAllMocks();
      }
    });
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
    const { element } = await open({}, { ...TEST_STANDOUTS, controls: [] });
    expect(element.textContent).toContain('no figures for their size and wealth are published');
    expect(element.querySelector('[data-testid="standouts-chips"]')).toBeNull();
  });

  it('says a stand-outs file that did not load is an error, not that none is published', async () => {
    const file = vi
      .spyOn(StandoutsData.prototype, 'standouts')
      .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    const { element } = await open({});
    file.mockRestore();
    expect(element.textContent).toContain('could not be loaded');
    expect(element.textContent).not.toContain('No figures for size and wealth are published');
  });

  it('says so when no stand-outs are published', async () => {
    const { element } = await open({}, null);
    expect(element.textContent).toContain('No figures for size and wealth are published');
  });

  describe('examples (ADR-0145)', () => {
    const example = (id: string, extra: Partial<StandoutsExample> = {}): StandoutsExample => ({
      id,
      title: `Title of ${id}`,
      question: `Question of ${id}?`,
      indicator: { datasetId: 'xx-schools', indicatorId: 'schools' },
      level: 'nuts3',
      lookFor: `Look at ${id}.`,
      ...extra,
    });
    const EXAMPLES = [
      example('of-a-control', { indicator: { datasetId: 'xx-income', indicatorId: 'income' } }),
      example('schools', { direction: 'below', theme: 'education', caveats: ['A caveat.'] }),
      example('doctors', { indicator: { datasetId: 'xx-doctors', indicatorId: 'doctors' } }),
    ];
    const shown = (element: HTMLElement) =>
      [...element.querySelectorAll<HTMLElement>('lx-example-gallery a.example')].map(
        (a) => a.dataset['example'],
      );

    it('opens a bare link on the first example it can open, with its list and its note', async () => {
      const { element, reports } = await open({}, TEST_STANDOUTS, standoutsCatalog(), EXAMPLES);
      expect(shown(element)).toEqual(['schools', 'doctors']);
      expect(reports.map((r) => r.state.indicator)).not.toContain('xx-doctors/doctors');
      expect(reports.at(-1)?.state).toEqual({
        indicator: 'xx-schools/schools',
        level: 'nuts3',
        period: '2024',
        direction: 'below',
        place: null,
      });
      expect(element.querySelector('[aria-current="true"]')?.getAttribute('data-example')).toBe(
        'schools',
      );
      const note = element.querySelector('lx-example-note');
      expect(note?.textContent).toContain('Look at schools.');
      expect(note?.querySelector('.template-caveats')?.textContent).toContain('A caveat.');
    });

    it('leaves a link that asks for something as it was', async () => {
      const { element, reports } = await open(
        { solevel: 'nuts3' },
        TEST_STANDOUTS,
        standoutsCatalog(),
        EXAMPLES,
      );
      const without = await (TestBed.resetTestingModule(), open({ solevel: 'nuts3' }));
      expect(reports.at(-1)?.state).toEqual(without.reports.at(-1)?.state);
      expect(shown(element)).toEqual(['schools', 'doctors']);
      expect(without.element.querySelector('lx-example-gallery')).toBeNull();
    });

    it('keeps the notes when the reader changes the list, and leads back to the example', async () => {
      const { element } = await open(
        { soind: 'xx-schools/schools', solevel: 'nuts3', sodir: 'above' },
        TEST_STANDOUTS,
        standoutsCatalog(),
        EXAMPLES,
      );
      const note = element.querySelector('lx-example-note')!;
      expect(note.textContent).toContain('Look at schools.');
      expect(element.querySelector('[aria-current]')).toBeNull();
      expect(note.querySelector('.changed a')?.getAttribute('href')).toContain('sodir=below');
    });
  });
});
