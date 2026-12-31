import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { DISTANCE_BANDS } from '../../../shared/analytics/distance-bands';
import { provideDistance } from '../../../testing/test-distance';
import { PanelUrlReport } from '../analytics-url-state';
import { DistanceUrlState } from '../distance-url-state';
import { DistanceChartComponent, freeSide } from './distance-chart.component';
import { BAND_COLOURS } from './distance-map.component';
import { DistancePanelComponent } from './distance-panel.component';

const PEOPLE = 'xx-people/people';
const RATE = 'xx-rate/rate';

async function open(inputs: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      ...provideDistance(),
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
    ],
  });
  const fixture = TestBed.createComponent(DistancePanelComponent);
  const reports: PanelUrlReport<DistanceUrlState>[] = [];
  fixture.componentInstance.stateChange.subscribe((r) => reports.push(r));
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };
  await settle();
  const element = fixture.nativeElement as HTMLElement;
  const chart = () =>
    fixture.debugElement.query(By.directive(DistanceChartComponent))
      ?.componentInstance as DistanceChartComponent;
  const cells = () =>
    [...element.querySelectorAll('tbody tr')].map((row) =>
      [...row.children].map((c) => c.textContent.trim()),
    );
  const notes = () => [...element.querySelectorAll('.notes li')].map((n) => n.textContent.trim());
  return { fixture, element, reports, chart, cells, notes, settle };
}

describe('DistancePanelComponent (ADR-0146)', () => {
  beforeAll(() => {
    const observer = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    };
    vi.stubGlobal('ResizeObserver', observer);
    vi.stubGlobal('IntersectionObserver', observer);
  });
  afterAll(() => vi.unstubAllGlobals());

  it('opens on the first example: the middle change of each band, 0 kept on the axis', async () => {
    const { reports, chart, cells, element, notes } = await open();
    expect(reports.at(-1)!.state).toEqual({
      indicator: PEOPLE,
      period: '2024',
      from: '2014',
      show: 'change',
      city: null,
      towns: false,
    });
    expect(reports.at(-1)!.notices).toEqual([]);
    expect(chart().lines()).toEqual([
      {
        name: '% change 2014–2024',
        earlier: false,
        values: [5, 12, null, null, null, null, null, null],
      },
    ]);
    expect(chart().fromZero()).toBe(true);
    expect(cells()[0]).toEqual(['0–10 km', '12', '5.0', '5.0 – 5.0']);
    expect(cells()[2]).toEqual(['15–20 km', '3', 'fewer than 5 places']);
    expect(element.querySelector('[data-example="people"]')!.getAttribute('aria-current')).toBe(
      'true',
    );
    expect(element.querySelector('h3')!.textContent).toContain('By distance');
    expect(element.querySelector('.intro')!.textContent).toBe(
      'A straight line. Large means many residents.',
    );
    expect(element.querySelector('.medium')!.textContent).toBe('Medium cities have rings too.');
    const said = notes().join('\n');
    expect(said).toContain('Places, not people.');
    expect(said).toContain('in no band: ALBA, BRAVA.');
    expect(said).toContain('differ from communes at any distance: 1.');
    expect(said).toContain('are not drawn: 15–20 km');
  });

  it('draws two periods, the earlier dashed, and says that the method changed between them', async () => {
    const { chart, notes, cells } = await open({ diind: RATE, diperiod: '2024', difrom: '2014' });
    expect(
      chart()
        .lines()
        .map((l) => [l.name, l.earlier]),
    ).toEqual([
      ['2014', true],
      ['2024', false],
    ]);
    const series = (chart().options() as { series: { lineStyle: { type: string } }[] }).series;
    expect(series.map((s) => s.lineStyle.type)).toEqual(['dashed', 'solid']);
    expect(cells()[0]).toHaveLength(6);
    expect(notes().join('\n')).toContain('The method changed in 2020');
  });

  it('gives no change across a break: says why instead of a chart', async () => {
    const { chart, element } = await open({
      diind: RATE,
      diperiod: '2024',
      difrom: '2014',
      dishow: 'change',
    });
    expect(chart()).toBeUndefined();
    expect(element.querySelector('lx-view-state')!.textContent).toContain(
      'No change from 2014 to 2024 is given',
    );
  });

  it('writes every value on a line that stands alone, and has no legend for it', async () => {
    const { chart } = await open({ diind: RATE, diperiod: '2020' });
    const options = chart().options() as { legend?: object; series: { label: object }[] };
    expect(options.legend).toBeUndefined();
    expect(options.series).toHaveLength(1);
    expect(options.series[0].label).toMatchObject({ show: true });
  });

  it('gives every band of the map a colour of its own', () => {
    expect(new Set(BAND_COLOURS).size).toBe(DISTANCE_BANDS.length);
  });

  it('writes a value on the side the line leaves free', () => {
    expect([0, 1, 2, 3].map((i) => freeSide([9, 5, 2, 6], i))).toEqual([
      'center',
      'left',
      'center',
      'center',
    ]);
    expect(freeSide([1, 5, 9], 1)).toBe('right');
    expect(freeSide([null, 5, null], 1)).toBe('center');
  });

  it('keeps one city and adds the towns', async () => {
    const { cells, notes, element } = await open({ diind: PEOPLE, dicity: '1', ditowns: '1' });
    expect(cells()[0][1]).toBe('6');
    expect(cells()[1][1]).toBe('7');
    expect(notes().join('\n')).toContain('in no band: ALBA.');
    expect(element.querySelector('.head h4')!.textContent).toContain('around Alba');
  });

  it('offers the cities by name and ranked indicators only, never the distance itself', async () => {
    const { fixture } = await open();
    const { selection } = fixture.componentInstance as unknown as {
      selection: {
        cities: () => { label: string }[];
        indicatorGroups: () => { items: { value: string }[] }[];
      };
    };
    expect(selection.cities().map((c) => c.label)).toEqual(['Alba', 'Brava']);
    expect(selection.indicatorGroups().flatMap((g) => g.items.map((i) => i.value))).toEqual([
      PEOPLE,
      RATE,
    ]);
  });

  it('says which parts of a link it could not use', async () => {
    const { reports } = await open({
      diind: 'xx-votes/votes',
      diperiod: '1990',
      difrom: '2030',
      dicity: '9',
      ditowns: 'x',
    });
    const { state, notices } = reports.at(-1)!;
    expect(state).toMatchObject({ period: '2024', from: null, city: null, towns: false });
    for (const part of ['xx-votes/votes', '1990', '2030', '“9”', '“x”']) {
      expect(notices.some((n) => n.includes(part))).toBe(true);
    }
  });

  it('asks for an earlier year when a link wants a change without one', async () => {
    const { reports, element } = await open({ diind: PEOPLE, dishow: 'change' });
    expect(reports.at(-1)!.state.show).toBeNull();
    expect(reports.at(-1)!.notices).toEqual(['To see the change, choose an earlier year.']);
    expect(element.querySelector('#distance-change-hint')).not.toBeNull();
  });

  it('downloads the bands with their numbers, notes and credits', async () => {
    const { element } = await open();
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      element.querySelector<HTMLButtonElement>('[data-testid="distance-csv"]')!.click();
      const lines = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
      expect(lines[0]).toBe(
        'from_km,to_km,places,places_with_value_change_2014_2024,median_change_2014_2024 [percent],q1_change_2014_2024 [percent],q3_change_2014_2024 [percent]',
      );
      expect(lines[1]).toBe('0,10,12,12,5,5,5');
      expect(lines[3]).toBe('15,20,3,3,,,');
      expect(lines[8].startsWith('60,,0,')).toBe(true);
      const text = lines.join('\n');
      expect(text).toContain('Medium cities have rings too.');
      expect(text).toContain('Source: Test office');
    } finally {
      vi.restoreAllMocks();
    }
  });
});
