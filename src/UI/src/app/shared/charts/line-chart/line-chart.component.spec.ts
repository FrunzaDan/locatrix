import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { seriesBreakCatalog } from '../../../testing/flagged-data';
import { valueFlag } from '../../analytics/flags';
import { LineChartComponent, LineSeries } from './line-chart.component';
import { KeyEvent } from '../../../core/config/country-content.constants';
import { KEY_EVENTS, KeyEventsSetting } from '../../../core/stores/key-events';

const dataset = seriesBreakCatalog().datasets[0];
const b = valueFlag(dataset, 'b');
const p = valueFlag(dataset, 'p');

interface MarkedSeries {
  readonly id?: string;
  readonly name?: string;
  readonly data?: (number | null)[];
  readonly endLabel?: unknown;
  readonly tooltip?: { readonly show: boolean };
  readonly markPoint?: { readonly symbol: string; readonly data: { coord: unknown[] }[] };
  readonly markLine?: {
    readonly label?: { readonly formatter: string };
    readonly data: { xAxis: string; name: string }[];
  };
}
interface ChartOption {
  readonly legend?: { readonly selected: Record<string, boolean> };
  readonly series: MarkedSeries[];
  readonly xAxis: { readonly data: string[] };
  readonly tooltip: { formatter: (params: unknown[]) => string };
}
/** The component's protected members these specs drive (the chart itself never loads in jsdom). */
interface ChartInternals {
  options: () => ChartOption;
  breakLines: () => { series: MarkedSeries[] };
  legendChanged: (event: { selected: Record<string, boolean> }) => void;
}

function render(series: LineSeries[], resolution: 'annual' | null = null) {
  TestBed.configureTestingModule({
    // Charts never load in tests (jsdom has no canvas); the option is what the chart is given.
    providers: [provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) })],
  });
  const fixture = TestBed.createComponent(LineChartComponent);
  fixture.componentRef.setInput('series', series);
  fixture.componentRef.setInput('unit', 'persons');
  fixture.componentRef.setInput('resolution', resolution);
  fixture.detectChanges();
  const chart = fixture.componentInstance as unknown as ChartInternals;
  const el = fixture.nativeElement as HTMLElement;
  /** Clicks legend entries as ECharts reports it: every series name → shown. */
  const toggle = (selected: Record<string, boolean>) => {
    chart.legendChanged({ selected });
    fixture.detectChanges();
  };
  const notes = () =>
    [...el.querySelectorAll('.flag-legend .break')].map((n) => n.textContent?.trim());
  /** Per series id, the names of the break lines it draws now (after the legend merge). */
  const lines = () =>
    Object.fromEntries(
      chart.breakLines().series.map((s) => [s.id, (s.markLine?.data ?? []).map((d) => d.name)]),
    );
  return { el, option: chart.options(), chart, fixture, toggle, notes, lines };
}

describe('LineChartComponent source flags', () => {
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

  const north: LineSeries = {
    id: 'XX1',
    name: 'North',
    color: '#123456',
    points: [
      { period: '2023', value: 95, flag: b },
      { period: '2024', value: 100, flag: p },
    ],
  };
  const south: LineSeries = {
    id: 'XX2',
    name: 'South',
    color: '#654321',
    points: [
      { period: '2023', value: 190, flag: b },
      { period: '2024', value: 200, flag: null },
    ],
  };
  const country: LineSeries = {
    id: 'XX',
    name: 'Testland',
    color: '#666666',
    points: [
      { period: '2022', value: 290 },
      { period: '2023', value: 295 },
    ],
  };

  it('draws a value with nothing beside it as a dot, also when every series has one period', () => {
    const one = (id: string, ...points: LineSeries['points']): LineSeries => ({
      id,
      name: id,
      color: '#123456',
      points,
    });
    const single = render([
      one('A', { period: '2021', value: 1 }),
      one('B', { period: '2021', value: 2 }),
    ]);
    expect(single.option.series.map((s) => s.markPoint?.data.map((d) => d.coord))).toEqual([
      [['2021', 1]],
      [['2021', 2]],
    ]);
  });

  it('draws a value between two gaps as a dot', () => {
    const gaps = render(
      [
        {
          id: 'A',
          name: 'A',
          color: '#123456',
          points: ['2018', '2019', '2021', '2023', '2024'].map((period) => ({ period, value: 5 })),
        },
        country,
      ],
      'annual',
    );
    expect(gaps.option.series[0].markPoint?.data.map((d) => d.coord)).toEqual([['2021', 5]]);
    expect(gaps.option.series[1].markPoint).toBeUndefined();
  });

  it('keeps a series hidden in the legend hidden when the chart is drawn anew, with its break elsewhere', () => {
    const { chart, fixture, toggle } = render([north, south]);
    toggle({ North: false, South: true });
    TestBed.inject(KeyEventsSetting).set(!TestBed.inject(KeyEventsSetting).shown());
    fixture.detectChanges();
    const { legend, series } = chart.options();
    expect(legend?.selected).toEqual({ North: false });
    expect(series[1].markLine?.data.map((d) => d.name)).toEqual(['Break in series: South']);
    localStorage.removeItem('lx-key-events');
    fixture.componentRef.setInput('series', [south, country]);
    fixture.detectChanges();
    expect(chart.options().legend?.selected).toEqual({});
  });

  it('gives a long name at the end of a line room to wrap', () => {
    const { option } = render([north, south]);
    expect(option.series[0].endLabel).toMatchObject({ width: 88, overflow: 'break' });
  });

  it('marks flagged points with a hollow point and draws the break once, from the flags', () => {
    const { option } = render([country, north, south]);
    expect(option.series[0].markPoint).toBeUndefined();
    expect(option.series[1].markPoint?.symbol).toBe('circle');
    // The break flag draws its dashed line, not a point.
    expect(option.series[1].markPoint?.data.map((d) => d.coord)).toEqual([['2024', 100]]);
    expect(option.series[2].markPoint).toBeUndefined();
    expect(option.series[0].markLine).toBeUndefined();
    expect(option.series[1].markLine?.label?.formatter).toBe('{b}');
    expect(option.series[1].markLine?.data).toEqual([
      { xAxis: '2023', name: 'Break in series: North, South' },
    ]);
    expect(option.series[2].markLine).toBeUndefined();
  });

  it('puts the label of a break on the first period inside the plot, off the y-axis numbers', () => {
    // North's break is in 2023, the axis's first period without the country (which starts in 2022).
    const { option, lines, chart } = render([north]);
    expect(option.series[0].markLine?.data).toEqual([
      {
        xAxis: '2023',
        name: 'Break in series: North',
        label: { position: 'insideEndBottom' },
      },
    ]);
    expect(lines()).toEqual({ XX1: ['Break in series: North'] });
    expect(chart.breakLines().series[0].markLine?.data[0]).toHaveProperty('label', {
      position: 'insideEndBottom',
    });
  });

  it('keeps the default side for a break after the first period', () => {
    expect(render([country, north]).option.series[1].markLine?.data).toEqual([
      { xAxis: '2023', name: 'Break in series: North' },
    ]);
  });

  it('names flags in the tooltip and explains them under the chart', () => {
    const { el, option } = render([country, north]);
    const html = option.tooltip.formatter([
      {
        seriesIndex: 0,
        dataIndex: 1,
        marker: '',
        seriesName: 'Testland',
        value: 295,
        axisValue: '2023',
      },
      {
        seriesIndex: 1,
        dataIndex: 1,
        marker: '',
        seriesName: 'North',
        value: 95,
        axisValue: '2023',
      },
    ]);
    expect(html).toContain('Testland&nbsp;&nbsp;<b>295 people</b><br/>');
    expect(html).toContain('North&nbsp;&nbsp;<b>95 people</b> (break in time series)');
    expect(html).toContain('Break in series (break in time series) for North');
    const legend = el.querySelector('.flag-legend')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(legend).toBe(
      'Flags: b = break in time series; p = provisional. ' +
        'Break in series (break in time series) in 2023 for North.',
    );
  });

  it('moves a shared break line to the next shown series and names only the shown ones', () => {
    const { toggle, notes, lines } = render([country, north, south]);
    expect(lines()).toEqual({ XX: [], XX1: ['Break in series: North, South'], XX2: [] });
    expect(notes()).toEqual(['Break in series (break in time series) in 2023 for North, South.']);

    toggle({ Testland: true, North: false, South: true });
    expect(lines()).toEqual({ XX: [], XX1: [], XX2: ['Break in series: South'] });
    expect(notes()).toEqual(['Break in series (break in time series) in 2023 for South.']);

    toggle({ Testland: true, North: true, South: true });
    expect(lines()).toEqual({ XX: [], XX1: ['Break in series: North, South'], XX2: [] });
  });

  it('hides the break line, its note and its tooltip line with the last series that carries it', () => {
    const { el, option, toggle, notes, lines } = render([country, north]);
    toggle({ Testland: true, North: false });
    expect(lines()).toEqual({ XX: [], XX1: [] });
    expect(notes()).toEqual([]);
    // No shown value is flagged any more, so the flag text under the chart goes too.
    expect(el.querySelector('.flag-legend')).toBeNull();
    // ECharts lists only the shown series in the axis tooltip.
    const html = option.tooltip.formatter([
      {
        seriesIndex: 0,
        dataIndex: 1,
        marker: '',
        seriesName: 'Testland',
        value: 295,
        axisValue: '2023',
      },
    ]);
    expect(html).not.toContain('Break in series');
  });

  it('keeps the break line when a series without a break is hidden', () => {
    const { toggle, notes, lines } = render([country, north]);
    toggle({ Testland: false, North: true });
    expect(lines()).toEqual({ XX: [], XX1: ['Break in series: North'] });
    expect(notes()).toEqual(['Break in series (break in time series) in 2023 for North.']);
  });

  it('shows every series again when it is given new series', () => {
    const { fixture, toggle, lines } = render([country, north, south]);
    toggle({ Testland: true, North: false, South: true });
    fixture.componentRef.setInput('series', [country, north, south]);
    fixture.detectChanges();
    expect(lines()).toEqual({ XX: [], XX1: ['Break in series: North, South'], XX2: [] });
  });

  it('adds nothing for series without flags', () => {
    const { el, option } = render([country]);
    // Only the values written at the ends of the line: no hollow point.
    const marks = option.series[0].markPoint?.data as { label?: { show: boolean } }[];
    expect(marks.every((m) => m.label?.show)).toBe(true);
    expect(option.series[0].markLine).toBeUndefined();
    expect(el.querySelector('.flag-legend')).toBeNull();
  });
});

describe('LineChartComponent context lines', () => {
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

  const line = (id: string, values: number[]): LineSeries => ({
    id,
    name: id,
    color: '#123456',
    points: values.map((value, i) => ({ period: String(2020 + i), value, flag: null })),
  });

  it('draws the other places after the lines, out of the legend, and says which one was clicked', () => {
    const { fixture } = render([line('XX1', [1, 2])]);
    fixture.componentRef.setInput('context', [line('XX2', [3, 4]), line('XX3', [5, 6])]);
    fixture.detectChanges();
    const chart = fixture.componentInstance as unknown as ChartInternals & {
      pick: (e: { seriesId?: string }) => void;
    };
    const ids = chart.options().series.map((s) => s.id);
    expect(ids).toEqual(['XX1', 'context:XX2#0', 'context:XX3#0']);
    const picked: string[] = [];
    fixture.componentInstance.contextPicked.subscribe((id) => picked.push(id));
    chart.pick({ seriesId: 'context:XX3#0' });
    chart.pick({ seriesId: 'XX1' });
    expect(picked).toEqual(['XX3']);
  });

  it('never joins a context line across a break in its series', () => {
    const { fixture } = render([line('XX1', [1, 2, 3])]);
    const broken = line('XX2', [3, 4, 9]);
    const points = broken.points.map((point, i) => (i === 2 ? { ...point, flag: b } : point));
    fixture.componentRef.setInput('context', [{ ...broken, points }]);
    fixture.detectChanges();
    const pieces = (fixture.componentInstance as unknown as ChartInternals)
      .options()
      .series.filter((s) => s.id?.startsWith('context:'));
    expect(pieces.map((s) => s.data)).toEqual([
      [3, 4, null],
      [null, null, 9],
    ]);
  });
});

describe('LineChartComponent model band (ADR-0041 amendment)', () => {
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

  const median: LineSeries = {
    id: 'XX1',
    name: 'North',
    color: '#123456',
    points: [
      { period: '2021-2050', value: 11 },
      { period: '2071-2100', value: 13 },
    ],
    band: {
      label: '10th–90th percentile of the models',
      low: [
        { period: '2021-2050', value: 10 },
        { period: '2071-2100', value: 11.5 },
      ],
      high: [
        { period: '2021-2050', value: 12 },
        { period: '2071-2100', value: 15 },
      ],
    },
  };

  it('splits a line at a break in its middle: no segment joins the two runs', () => {
    const east: LineSeries = {
      id: 'XX3',
      name: 'East',
      color: '#123456',
      points: [
        { period: '2021', value: 10 },
        { period: '2022', value: 11 },
        { period: '2023', value: 20, flag: b },
        { period: '2024', value: 21 },
      ],
    };
    const { option } = render([east]);
    expect(option.series[0].data).toEqual([10, 11, null, null]);
    const twin = option.series.find((s) => s.id === 'XX3:after-break')!;
    expect(twin.name).toBe('East');
    expect(twin.data).toEqual([null, null, 20, 21]);
    expect(twin.tooltip?.show).toBe(false);
    // The tooltip reads the line's own value at a period drawn by its twin.
    const html = option.tooltip.formatter([
      {
        seriesIndex: 0,
        dataIndex: 2,
        marker: '',
        seriesName: 'East',
        value: null,
        axisValue: '2023',
      },
    ]);
    expect(html).toContain('East&nbsp;&nbsp;<b>20 people</b> (break in time series)');
  });

  it('puts a missing period on the axis as a gap and says it under the chart', () => {
    const west: LineSeries = {
      id: 'XX4',
      name: 'West',
      color: '#123456',
      points: [
        { period: '2019', value: 1 },
        { period: '2020', value: 2 },
        { period: '2022', value: 4 },
      ],
    };
    const { option, el } = render([west], 'annual');
    expect(option.xAxis.data).toEqual(['2019', '2020', '2021', '2022']);
    expect(option.series[0].data).toEqual([1, 2, null, 4]);
    expect(el.querySelector('.gap-note')?.textContent?.trim()).toBe('No value for 2021');
  });

  it('expects no period without a resolution: only the published ones on the axis', () => {
    const { option, el } = render([
      {
        id: 'XX4',
        name: 'West',
        color: '#123456',
        points: [
          { period: '2019', value: 1 },
          { period: '2022', value: 4 },
        ],
      },
    ]);
    expect(option.xAxis.data).toEqual(['2019', '2022']);
    expect(el.querySelector('.gap-note')).toBeNull();
  });

  it('draws the band as a stacked area after the line, says its label in the tooltip and under the chart', () => {
    const { option, el } = render([median]);
    const series = option.series as unknown as {
      id: string;
      name: string;
      stack?: string;
      data: (number | null)[];
      areaStyle?: object;
    }[];
    expect(series.map((s) => s.id)).toEqual(['XX1', 'XX1:band-low', 'XX1:band']);
    // The band shares its line's name, so hiding the line in the legend hides its band.
    expect(series.map((s) => s.name)).toEqual(['North', 'North', 'North']);
    expect(series[1].data).toEqual([10, 11.5]);
    expect(series[2].data).toEqual([2, 3.5]);
    expect(series[2].areaStyle).toBeDefined();
    expect(series[1].stack).toBe(series[2].stack);
    const tooltip = option.tooltip.formatter([
      {
        seriesIndex: 0,
        dataIndex: 0,
        marker: '',
        seriesName: 'North',
        value: 11,
        axisValue: '2021-2050',
      },
    ]);
    expect(tooltip).toContain('10th–90th percentile of the models');
    expect(tooltip).toContain('10 – 12 people');
    expect(el.querySelector('.band-note')?.textContent).toContain(
      'Shaded band: 10th–90th percentile of the models',
    );
    expect(el.textContent).not.toMatch(/confidence/i);
  });

  it('draws no band for a line without one', () => {
    const { option, el } = render([{ ...median, band: undefined }]);
    expect(option.series).toHaveLength(1);
    expect(el.querySelector('.band-note')).toBeNull();
  });
});

describe('LineChartComponent key events (ADR-0093)', () => {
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

  const union: KeyEvent = {
    id: 'union',
    date: '2023-06-01',
    label: 'Joined the Union',
    icon: 'flag',
    sourceName: 'Union',
    sourceUrl: 'https://example.org/union',
  };
  const later: KeyEvent = { ...union, id: 'later', date: '2031-01-01', label: 'Later' };

  function renderWithEvents(events: readonly KeyEvent[]) {
    TestBed.configureTestingModule({
      providers: [
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        { provide: KEY_EVENTS, useValue: signal(events) },
      ],
    });
    const fixture = TestBed.createComponent(LineChartComponent);
    fixture.componentRef.setInput('series', [
      {
        id: 'XX1',
        name: 'North',
        color: '#123456',
        points: [
          { period: '2022', value: 1 },
          { period: '2023', value: 2 },
          { period: '2024', value: 3 },
        ],
      },
    ]);
    fixture.detectChanges();
    const chart = fixture.componentInstance as unknown as ChartInternals;
    return { option: chart.options(), chart, fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('marks the events on the axis, names them in the tooltip and keys them under the chart', () => {
    const { option, el } = renderWithEvents([union, later]);

    const events = option.series.filter((s) => s.id?.startsWith('key-event:'));
    expect(events.flatMap((s) => s.markLine?.data.map((d) => d.xAxis))).toEqual(['2023']);
    expect(option.series.at(-1)?.id).toBe('key-event:union');
    const html = option.tooltip.formatter([
      {
        seriesIndex: 0,
        dataIndex: 1,
        marker: '',
        seriesName: 'North',
        value: 2,
        axisValue: '2023',
      },
    ]);
    expect(html).toContain('<i>Joined the Union (');
    const key = el.querySelector('lx-key-events-key')!;
    expect(key.querySelector('mat-slide-toggle')?.textContent).toContain('Key events');
    expect(key.textContent).toContain('Joined the Union');
    expect(key.textContent).not.toContain('Later');
    expect(key.querySelector('a')?.getAttribute('href')).toBe('https://example.org/union');
  });

  it('hides the events on every chart when switched off, keeping the switch, and remembers it', () => {
    localStorage.removeItem('lx-key-events');
    const { chart, fixture, el } = renderWithEvents([union]);
    const setting = TestBed.inject(KeyEventsSetting);
    expect(setting.shown()).toBe(true);

    setting.set(false);
    fixture.detectChanges();

    expect(chart.options().series.some((s) => s.id?.startsWith('key-event:'))).toBe(false);
    const key = el.querySelector('lx-key-events-key')!;
    expect(key.querySelector('mat-slide-toggle')).not.toBeNull();
    expect(key.textContent).not.toContain('Joined the Union');
    expect(localStorage.getItem('lx-key-events')).toBe('off');
    localStorage.removeItem('lx-key-events');
  });

  it('draws no event series and no key without events', () => {
    const { option, el } = renderWithEvents([]);

    expect(option.series.some((s) => s.id?.startsWith('key-event:'))).toBe(false);
    expect(el.querySelector('lx-key-events-key')?.textContent?.trim()).toBe('');
  });
});
