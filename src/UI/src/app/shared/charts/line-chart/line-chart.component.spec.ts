import { TestBed } from '@angular/core/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { seriesBreakCatalog } from '../../../testing/flagged-data';
import { valueFlag } from '../../analytics/flags';
import { LineChartComponent, LineSeries } from './line-chart.component';

const dataset = seriesBreakCatalog().datasets[0];
const b = valueFlag(dataset, 'b');
const p = valueFlag(dataset, 'p');

interface MarkedSeries {
  readonly id?: string;
  readonly markPoint?: { readonly symbol: string; readonly data: { coord: unknown[] }[] };
  readonly markLine?: {
    readonly label?: { readonly formatter: string };
    readonly data: { xAxis: string; name: string }[];
  };
}
interface ChartOption {
  readonly series: MarkedSeries[];
  readonly tooltip: { formatter: (params: unknown[]) => string };
}
/** The component's protected members these specs drive (the chart itself never loads in jsdom). */
interface ChartInternals {
  options: () => ChartOption;
  breakLines: () => { series: MarkedSeries[] };
  legendChanged: (event: { selected: Record<string, boolean> }) => void;
}

function render(series: LineSeries[]) {
  TestBed.configureTestingModule({
    // Charts never load in tests (jsdom has no canvas); the option is what the chart is given.
    providers: [provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) })],
  });
  const fixture = TestBed.createComponent(LineChartComponent);
  fixture.componentRef.setInput('series', series);
  fixture.componentRef.setInput('unit', 'persons');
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

  it('marks flagged points with a diamond and draws the break once, from the flags', () => {
    const { option } = render([country, north, south]);
    expect(option.series[0].markPoint).toBeUndefined();
    expect(option.series[1].markPoint?.symbol).toBe('diamond');
    expect(option.series[1].markPoint?.data.map((d) => d.coord)).toEqual([
      ['2023', 95],
      ['2024', 100],
    ]);
    expect(option.series[2].markPoint?.data.map((d) => d.coord)).toEqual([['2023', 190]]);
    expect(option.series[0].markLine).toBeUndefined();
    expect(option.series[1].markLine?.label?.formatter).toBe('{b}');
    expect(option.series[1].markLine?.data).toEqual([
      { xAxis: '2023', name: 'Break in series: North, South' },
    ]);
    expect(option.series[2].markLine).toBeUndefined();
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
      'Flags set by the source: b = break in time series; p = provisional. ' +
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
    expect(option.series[0].markPoint).toBeUndefined();
    expect(option.series[0].markLine).toBeUndefined();
    expect(el.querySelector('.flag-legend')).toBeNull();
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
