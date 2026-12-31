import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { ABOVE_SAME, RATING, SEQUENTIAL_NEUTRAL } from '../../../core/theme/palette';
import { ClustersArtifact } from '../../../interfaces/clusters';
import { ClustersExample } from '../../../interfaces/content';
import { GeographyArtifact } from '../../../interfaces/geography';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { TEST_EXAMPLES } from '../../../testing/fake-data-source';
import { moransI } from '../../../shared/analytics/morans';
import type { ScatterPoint } from '../../../shared/charts/scatter-chart/scatter-chart.component';
import type { SwatchEntry } from '../../../shared/map/swatch-legend/swatch-legend.component';
import {
  CLUSTER_IDS,
  CLUSTER_ISLAND,
  CLUSTER_NEIGHBOURS,
  CLUSTER_VALUES,
  ClustersDataSource,
  provideClusters,
  TEST_CLUSTERS,
} from '../../../testing/test-clusters';
import { PanelUrlReport } from '../analytics-url-state';
import { ClustersUrlState } from '../clusters-url-state';
import { ClustersPanelComponent } from './clusters-panel.component';
import { ClusterRow } from './clusters-model';
import { ClustersMapComponent } from './clusters-map.component';

const UNEMPLOYMENT = 'xx-unemployment/unemployment';
const INCOME = 'xx-income/income';
const TURNOUT = 'xx-turnout/turnout';
const PARTY = 'xx-party/party';

interface Internals {
  indicatorGroups: () => readonly { items: readonly { value: string }[] }[];
  chips: () => { moransI: string; z: string; p: string; n: string; islands: string } | null;
  moran: () => { moransI: number; n: number } | null;
  rows: () => readonly ClusterRow[];
  notes: () => readonly string[];
  scatterPoints: () => readonly ScatterPoint[];
  labelOrder: () => readonly string[];
}

/** The test values of an indicator at 2024, as the panel reads them. */
function values(name: string): Map<string, number> {
  const map = new Map<string, number>();
  CLUSTER_IDS.forEach((id, i) => {
    const v = CLUSTER_VALUES[name](i);
    if (v !== undefined) {
      map.set(id, v);
    }
  });
  return map;
}

async function open(
  inputs: Record<string, string>,
  clusters: ClustersArtifact | null = TEST_CLUSTERS,
  examples?: readonly ClustersExample[],
  data = new ClustersDataSource(clusters),
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      ...provideClusters(clusters),
      { provide: LocatrixDataSource, useValue: data },
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
    ],
  });
  data.examplesValue = { ...TEST_EXAMPLES, clusters: examples };
  const fixture = TestBed.createComponent(ClustersPanelComponent);
  const reports: PanelUrlReport<ClustersUrlState>[] = [];
  fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  for (let i = 0; i < 6; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const panel = fixture.componentInstance as unknown as Internals;
  const legend = (): readonly SwatchEntry[] =>
    fixture.debugElement.query(By.directive(ClustersMapComponent)).componentInstance.legend();
  return { fixture, panel, legend, reports, element: fixture.nativeElement as HTMLElement };
}

/** 120 regions in a row, each touching the next: more than the table draws at once. */
const LONG_IDS = Array.from({ length: 120 }, (_, i) => `XX${String(i + 1).padStart(3, '0')}`);
const LONG_CLUSTERS: ClustersArtifact = {
  ...TEST_CLUSTERS,
  ids: LONG_IDS,
  neighbours: LONG_IDS.map((_, i) => [i - 1, i + 1].filter((n) => n >= 0 && n < LONG_IDS.length)),
  islands: 0,
};
class LongClustersData extends ClustersDataSource {
  constructor() {
    super(LONG_CLUSTERS);
  }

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
    const name = datasetId.replace(/^xx-/, '');
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: LONG_IDS.flatMap((id, i) => [
        [name, id, '2023', i] as const,
        [name, id, '2024', i + (i % 3)] as const,
      ]),
    });
  }
}

/** Opens (or closes) the table under the results, as a click on its summary does. */
async function toggleTable(
  { fixture, element }: { fixture: ComponentFixture<unknown>; element: HTMLElement },
  open = true,
): Promise<void> {
  const details = element.querySelector<HTMLDetailsElement>('details.table-details')!;
  details.open = open;
  details.dispatchEvent(new Event('toggle'));
  await fixture.whenStable();
}

/** Clicks the table's CSV button and returns the downloaded file's lines. */
async function csvOf(el: HTMLElement): Promise<string[]> {
  const blobs: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return 'blob:test';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  try {
    el.querySelector<HTMLButtonElement>('.table-head button')!.click();
    return (await blobs[0].text()).replace('﻿', '').split('\r\n');
  } finally {
    vi.restoreAllMocks();
  }
}

describe('ClustersPanelComponent (ADR-0086)', () => {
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

  it('opens on the top of the build list, at the coarsest level, at the tested period, p ≤ 0.05', async () => {
    const { reports } = await open({});
    const report = reports.at(-1)!;
    expect(report.state).toEqual({
      indicator: UNEMPLOYMENT,
      level: 'nuts3',
      period: '2024',
      significance: null,
    });
    expect(report.notices).toEqual([]);
  });

  it('heads the table’s place column with the level name as written, not in lower case', async () => {
    const view = await open({});
    await toggleTable(view);
    const { element } = view;
    expect(element.querySelector('.table-scroll thead th')?.textContent?.trim()).toBe('Region');
  });

  it('goes up to the controls when a row of the list is opened, not for a new tab', async () => {
    const { fixture, element } = await open({});
    vi.spyOn(element.querySelector('.controls')!, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, -900, 800, 120),
    );
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    const row = element.querySelector<HTMLElement>('lx-clusters-list a.open')!;
    window.addEventListener('click', (e) => e.preventDefault(), { once: true });
    row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    await fixture.whenStable();
    expect(scroll).not.toHaveBeenCalled();
    row.click();
    await vi.waitFor(() => expect(scroll).toHaveBeenCalledOnce());
    // Just under the top bar.
    expect(scroll.mock.lastCall![0]).toMatchObject({ top: -900 - 72 });
    vi.restoreAllMocks();
  });

  it('offers numeric indicators, sensitive ones included, never a categorical one', async () => {
    const { panel } = await open({});
    const keys = panel.indicatorGroups().flatMap((g) => g.items.map((i) => i.value));
    expect(keys).toEqual(expect.arrayContaining([UNEMPLOYMENT, INCOME, TURNOUT]));
    expect(keys).not.toContain(PARTY);
  });

  it('computes the global chips from the published neighbours, leaving out the island and a place without a value', async () => {
    const { panel, element } = await open({ clind: INCOME });
    const expected = moransI({
      ids: CLUSTER_IDS,
      neighbours: CLUSTER_NEIGHBOURS,
      values: values('income'),
    })!;
    expect(panel.moran()!.moransI).toBeCloseTo(expected.moransI, 12);
    expect(panel.moran()!.n).toBe(35);
    expect(panel.chips()!.n).toBe('35');
    expect(panel.chips()!.islands).toBe('1');
    expect(panel.rows().map((r) => r.id)).not.toContain(CLUSTER_ISLAND);
    expect(panel.notes().some((n) => n.includes('without a value'))).toBe(true);
    expect(element.querySelectorAll('lx-correlation-stat')).toHaveLength(6);
  });

  it('colours a lower-is-better indicator better or worse: high unemployment clusters red, low green', async () => {
    const { panel, legend } = await open({ clind: UNEMPLOYMENT });
    const west = panel.rows().find((r) => r.id === 'XX07')!;
    expect(west.category).toBe('high-high');
    const highHigh = legend().find((e) => e.label.startsWith('High among high'))!;
    expect(highHigh.label).toContain('worse side');
    expect(RATING.slice(0, 10)).toContain(highHigh.color);
    const lowLow = legend().find((e) => e.label.startsWith('Low among low'))!;
    expect(RATING.slice(11)).toContain(lowLow.color);
    // Island: a grey "not counted" entry.
    expect(legend().at(-1)!.count).toBe(1);
  });

  it('draws a sensitive indicator in neutral colours and names no place on the chart', async () => {
    const { panel, legend } = await open({ clind: TURNOUT });
    const colours = legend()
      .slice(0, -1)
      .map((e) => e.color);
    for (const c of colours) {
      expect([...SEQUENTIAL_NEUTRAL, ABOVE_SAME]).toContain(c);
    }
    expect(legend().some((e) => e.label.includes('side'))).toBe(false);
    expect(panel.labelOrder()).toEqual([]);
    expect(panel.notes().some((n) => n.includes('neutral colours'))).toBe(true);
  });

  it('keeps the same pseudo p-values for the same view (seeded permutations)', async () => {
    const first = (await open({ clind: INCOME })).panel.rows().map((r) => r.pseudoP);
    TestBed.resetTestingModule();
    const again = (await open({ clind: INCOME })).panel.rows().map((r) => r.pseudoP);
    expect(again).toEqual(first);
  });

  it('takes p ≤ 0.01 from the link and refuses a significance it does not offer', async () => {
    const strict = await open({ clind: INCOME, clp: '0.01' });
    expect(strict.reports.at(-1)!.state.significance).toBe('0.01');
    TestBed.resetTestingModule();
    const bad = await open({ clind: INCOME, clp: '0.5' });
    const report = bad.reports.at(-1)!;
    expect(report.state.significance).toBeNull();
    expect(report.notices.some((n) => n.includes('“0.5”'))).toBe(true);
  });

  it('says when the link names an indicator it cannot show, and shows the default', async () => {
    const { reports } = await open({ clind: PARTY });
    const report = reports.at(-1)!;
    expect(report.state.indicator).toBe(UNEMPLOYMENT);
    expect(report.notices.some((n) => n.includes(PARTY))).toBe(true);
  });

  it('lists the build file most alike first, with a search and category chips, each row a link to its view', async () => {
    const { fixture, element } = await open({});
    const rows = () => [...element.querySelectorAll<HTMLAnchorElement>('lx-clusters-list .row a')];
    expect(rows().map((a) => a.textContent)).toEqual([
      expect.stringContaining('Unemployment rate'),
      expect.stringContaining('Income per inhabitant'),
      expect.stringContaining('Mean temperature'),
      expect.stringContaining('Turnout'),
    ]);
    expect(rows()[1].getAttribute('href')).toContain('clind=xx-income%2Fincome');
    expect(rows()[0].getAttribute('aria-current')).toBe('true');
    const search = element.querySelector<HTMLInputElement>('lx-clusters-list input')!;
    search.value = 'temp';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);
    search.value = '';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const chip = [...element.querySelectorAll<HTMLButtonElement>('lx-clusters-list .chip')].find(
      (b) => b.textContent?.includes('elections'),
    )!;
    chip.click();
    fixture.detectChanges();
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(rows()).toHaveLength(1);
    expect(element.querySelector('lx-clusters-list .sensitive')).not.toBeNull();
  });

  it('downloads the table with the method, the global statistic and the credits', async () => {
    const { element } = await open({ clind: INCOME });
    const lines = await csvOf(element);
    expect(lines[0]).toContain('local_moran_i');
    expect(lines.filter((l) => l.startsWith('XX'))).toHaveLength(35);
    expect(lines.some((l) => l.includes("Moran's I ="))).toBe(true);
    expect(lines.some((l) => l.includes('999'))).toBe(true);
    expect(lines.some((l) => l.includes('Test office'))).toBe(true);
  });

  describe('with more places than the table draws at once', () => {
    const openLong = () =>
      open({ clind: INCOME }, LONG_CLUSTERS, undefined, new LongClustersData());
    const rowsOf = (el: HTMLElement) => [
      ...el.querySelectorAll<HTMLElement>('.table-details tbody tr'),
    ];
    const more = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('.table-details lx-more-rows button');

    it('draws no row while closed, the first 50 once opened, and more on request', async () => {
      const view = await openLong();
      const { element, fixture, panel } = view;
      expect(panel.rows()).toHaveLength(120);
      expect(rowsOf(element)).toHaveLength(0);
      expect(more(element)).toBeNull();

      await toggleTable(view);
      expect(rowsOf(element)).toHaveLength(50);
      expect(more(element)!.textContent).toContain('Show 50 more');
      more(element)!.click();
      await fixture.whenStable();
      expect(rowsOf(element)).toHaveLength(100);
      expect(more(element)!.textContent).toContain('Show 20 more');
      more(element)!.click();
      await fixture.whenStable();
      expect(rowsOf(element).map((r) => r.querySelector('a')!.textContent!.trim())).toEqual(
        panel.rows().map((r) => r.name),
      );
      expect(more(element)).toBeNull();

      await toggleTable(view, false);
      expect(rowsOf(element)).toHaveLength(0);
    });

    it('moves the focus to the table when the button goes with the last rows', async () => {
      const view = await openLong();
      const { element, fixture } = view;
      document.body.append(element);
      try {
        await toggleTable(view);
        more(element)!.focus();
        more(element)!.click();
        await fixture.whenStable();
        expect(document.activeElement).toBe(more(element));
        more(element)!.click();
        await fixture.whenStable();
        expect(document.activeElement).toBe(element.querySelector('.table-details .table-scroll'));
      } finally {
        element.remove();
      }
    });

    it('goes back to 50 rows when the values change', async () => {
      const view = await openLong();
      const { element, fixture, panel } = view;
      await toggleTable(view);
      more(element)!.click();
      await fixture.whenStable();
      expect(rowsOf(element)).toHaveLength(100);
      const before = panel.rows();
      fixture.componentRef.setInput('clperiod', '2023');
      for (let i = 0; i < 4; i++) {
        await fixture.whenStable();
      }
      expect(panel.rows()).not.toBe(before);
      await toggleTable(view);
      expect(rowsOf(element)).toHaveLength(50);
    });

    it('downloads every place, whatever is drawn', async () => {
      const { element } = await openLong();
      const lines = await csvOf(element);
      expect(lines.filter((l) => l.startsWith('XX'))).toHaveLength(120);
    });

    it('keeps the links as they are while the pointer moves over the page', async () => {
      const view = await openLong();
      await toggleTable(view);
      const rows = (view.panel as unknown as { tableRows: () => unknown }).tableRows;
      const before = rows();
      rowsOf(view.element)[3].dispatchEvent(new Event('mouseenter'));
      await view.fixture.whenStable();
      expect(rowsOf(view.element)[3].classList).toContain('lx-pointed');
      expect(rows()).toBe(before);
    });
  });

  it('puts the places on the Moran scatter in standard deviations, coloured by category', async () => {
    const { panel } = await open({ clind: INCOME });
    const points = panel.scatterPoints();
    expect(points).toHaveLength(35);
    const meanX = points.reduce((s, p) => s + p.x, 0) / points.length;
    expect(Math.abs(meanX)).toBeLessThan(1e-9);
    expect(points.every((p) => !!p.color && !!p.note)).toBe(true);
  });

  it('says so when the build published no neighbours for the level, and still reports its state', async () => {
    const { reports, element } = await open({}, null);
    expect(element.textContent).toContain('No neighbours were published');
    expect(reports.at(-1)!.state.level).toBe('nuts3');
  });

  describe('examples (ADR-0145)', () => {
    const example = (name: string, extra: Partial<ClustersExample> = {}): ClustersExample => ({
      id: `${name}-neighbours`,
      title: `Title of ${name}`,
      question: `Question of ${name}?`,
      indicator: { datasetId: `xx-${name}`, indicatorId: name },
      level: 'nuts3',
      lookFor: `Look at ${name}.`,
      ...extra,
    });
    const EXAMPLES = [example('party'), example('income', { period: '2023' }), example('turnout')];
    const cards = (element: HTMLElement) =>
      [...element.querySelectorAll<HTMLElement>('lx-example-gallery a.example')].map(
        (a) => a.dataset['example'],
      );

    it('opens a bare link on the first example it can open', async () => {
      const { element, reports } = await open({}, TEST_CLUSTERS, EXAMPLES);
      // A categorical indicator is never offered: its example is hidden.
      expect(cards(element)).toEqual(['income-neighbours', 'turnout-neighbours']);
      expect(new Set(reports.map((r) => r.state.indicator))).toEqual(new Set([INCOME]));
      expect(reports.at(-1)?.state).toEqual({
        indicator: INCOME,
        level: 'nuts3',
        period: '2023',
        significance: null,
      });
      expect(element.querySelector('[aria-current="true"]')?.getAttribute('data-example')).toBe(
        'income-neighbours',
      );
      expect(element.querySelector('lx-example-note')?.textContent).toContain('Look at income.');
    });

    it('leaves a link that asks for something as it was, and shows no note there', async () => {
      const { element, reports } = await open({ clp: '0.01' }, TEST_CLUSTERS, EXAMPLES);
      expect(reports.at(-1)?.state.indicator).toBe(UNEMPLOYMENT);
      expect(element.querySelector('lx-example-note')).toBeNull();
      expect(cards(element)).toHaveLength(2);
    });

    it('opens on the build’s top entry where no example is published', async () => {
      const { element, reports } = await open({});
      expect(reports.at(-1)?.state.indicator).toBe(UNEMPLOYMENT);
      expect(element.querySelector('lx-example-gallery')).toBeNull();
    });
  });
});
