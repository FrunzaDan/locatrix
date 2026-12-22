import { TestBed } from '@angular/core/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { PARENT_NAME } from '../../hover-card/parent-name';
import { chartChrome } from '../chart-theme';
import { labelOption } from './scatter-labels';
import {
  identityLine,
  MOVE_MAX_DOTS,
  MOVE_MS,
  ScatterChartComponent,
  ScatterPoint,
} from './scatter-chart.component';

interface ScatterDatum {
  readonly id?: string;
  readonly groupId?: string;
  readonly value: [number, number];
  readonly symbolSize?: number;
  readonly details?: string[];
  readonly label?: unknown;
  readonly itemStyle?: {
    readonly borderType?: string;
    readonly opacity?: number;
    readonly borderWidth?: number;
  };
}
interface ChartOption {
  readonly xAxis: { readonly type: string };
  readonly yAxis: { readonly type: string; readonly axisLine?: unknown };
  readonly animation?: boolean;
  readonly series: {
    readonly type: string;
    readonly data: (ScatterDatum | number[])[];
    readonly universalTransition?: { readonly enabled: boolean };
    readonly labelLayout?: unknown;
    readonly animationDurationUpdate?: number;
    readonly animationThreshold?: number;
  }[];
  readonly tooltip: { formatter: (p: { data: ScatterDatum & { name: string } }) => string };
}
/** The component's protected option (the chart itself never loads in jsdom). */
interface ChartInternals {
  options: () => ChartOption;
}

const AXIS = { label: 'A', unit: '', decimals: 0 };

function render(points: ScatterPoint[], inputs: Record<string, unknown> = {}): ChartOption {
  TestBed.configureTestingModule({
    providers: [
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      { provide: PARENT_NAME, useValue: (id: string) => (id === 'b' ? 'Sibiu' : undefined) },
    ],
  });
  const fixture = TestBed.createComponent(ScatterChartComponent);
  fixture.componentRef.setInput('points', points);
  fixture.componentRef.setInput('x', AXIS);
  fixture.componentRef.setInput('y', { ...AXIS, label: 'B' });
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  return (fixture.componentInstance as unknown as ChartInternals).options();
}

describe('ScatterChartComponent', () => {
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

  const points: ScatterPoint[] = [
    { id: 'a', name: 'A', x: 10, y: 100 },
    { id: 'b', name: 'B', x: 1000, y: 10, details: ['Population, published: 1 in 2020'] },
  ];

  it('draws value axes and a straight trend between the extreme X values', () => {
    const option = render(points, { trend: { slope: 2, intercept: 1 } });
    expect(option.xAxis.type).toBe('value');
    expect(option.series[1].data).toEqual([
      [10, 21],
      [1000, 2001],
    ]);
  });

  it('keeps the Y axis, with its name, at the left edge when X has negative values', () => {
    const option = render([{ id: 'a', name: 'A', x: -10, y: 1 }, ...points]);
    expect(option.yAxis.axisLine).toEqual({ show: false, onZero: false });
  });

  it('draws the 45° line y = x over both axes instead of the trend, when asked', () => {
    // X from 10 to 1000, Y from 10 to 100: the line runs from the lowest to the highest value on either axis.
    const option = render(points, { identity: true, trend: { slope: 2, intercept: 1 } });
    expect(option.series).toHaveLength(2);
    expect(option.series[1].data).toEqual([
      [10, 10],
      [1000, 1000],
    ]);
    expect(identityLine([])).toBeNull();
  });

  it('draws log axes, the trend given in log10 values drawn back as data values', () => {
    // log10 y = 1 + 0.5 · log10 x: from x = 10 (y = 10^1.5) to x = 1000 (y = 10^2.5).
    const option = render(points, {
      trend: { slope: 0.5, intercept: 1 },
      logX: true,
      logY: true,
    });
    expect(option.xAxis.type).toBe('log');
    expect(option.yAxis.type).toBe('log');
    const [start, end] = option.series[1].data as number[][];
    expect(start[0]).toBeCloseTo(10, 8);
    expect(start[1]).toBeCloseTo(10 ** 1.5, 8);
    expect(end[0]).toBeCloseTo(1000, 8);
    expect(end[1]).toBeCloseTo(10 ** 2.5, 8);
  });

  it('sizes dots, rings the unsized ones and adds detail lines to the tooltip', () => {
    const option = render([
      { ...points[0], size: 30 },
      { ...points[1], size: 10, unsized: true },
    ]);
    const data = option.series[0].data as ScatterDatum[];
    expect(data.map((d) => d.symbolSize)).toEqual([30, 10]);
    expect(data[1].itemStyle?.borderType).toBe('dashed');
    const card = option.tooltip.formatter({ data: { ...data[1], name: 'B' } });
    expect(card).toContain('Population, published: 1 in 2020');
    // The hover card (hover wave, idea 1): the parent's name under the title.
    expect(card).toContain('Sibiu');
  });

  it('keys each dot by its place, so a new case moves every place from its old position to its new one', () => {
    const option = render(points);
    const data = option.series[0].data as ScatterDatum[];
    expect(data.map((d) => [d.id, d.groupId])).toEqual([
      ['a', 'a'],
      ['b', 'b'],
    ]);
    // The tooltip shows the new values only (never one in between): it reads the data, not the animated position.
    expect(option.tooltip.formatter({ data: { ...data[0], name: 'A' } })).toContain('A: 10');
    // jsdom has no matchMedia: motion is on, with the universal transition between cases.
    expect(option.series[0].universalTransition).toEqual({ enabled: true });
    expect(option.series[0].animationDurationUpdate).toBe(MOVE_MS);
    // Every municipality still moves: past ECharts' default of 2000 elements the series would not animate at all.
    expect(option.series[0].animationThreshold).toBe(MOVE_MAX_DOTS);
    expect(MOVE_MAX_DOTS).toBeGreaterThan(2000);
  });

  it('does not move the dots under reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      const option = render(points);
      expect(option.animation).toBe(false);
      expect(option.series[0].universalTransition).toBeUndefined();
    } finally {
      vi.stubGlobal('matchMedia', undefined);
    }
  });

  it('picks out the selected dots with a ring and fades the others (idea 5)', () => {
    const option = render(points, { selected: ['b'] });
    const [a, b] = option.series[0].data as ScatterDatum[];
    expect(a.itemStyle?.opacity).toBe(0.18);
    expect(b.itemStyle?.opacity).toBe(1);
    expect(b.itemStyle?.borderWidth).toBe(2);
  });

  it('fades nothing when nothing is selected', () => {
    const plain = render(points, { selected: [] }).series[0].data as ScatterDatum[];
    expect(plain[0].itemStyle?.opacity).toBeUndefined();
  });

  it('writes no name before the chart has placed them, and leaves overlap to its own placement', () => {
    const option = render(points, { labelled: ['a'], labelOrder: ['a', 'b'] });
    const data = option.series[0].data as ScatterDatum[];
    expect(data.map((d) => d.label)).toEqual([undefined, undefined]);
    // ECharts' hideOverlap ranks by dot size and ignores dots: replaced by placeLabels.
    expect(option.series[0].labelLayout).toBeUndefined();
  });

  it('writes a name on its side with a halo in the surface colour, the reading’s names in bold', () => {
    const chrome = chartChrome('light');
    const right = labelOption('right', points[0], true, chrome);
    expect(right).toMatchObject({
      show: true,
      position: 'right',
      distance: 4,
      color: chrome.ink.primary,
      fontWeight: 600,
      fontSize: 11,
      textBorderColor: chrome.ink.surface,
      textBorderWidth: 3,
    });
    const corner = labelOption('topLeft', points[0], false, chrome);
    expect(corner).toMatchObject({ align: 'right', verticalAlign: 'bottom', fontWeight: 400 });
    expect(corner['color']).toBe(chrome.ink.secondary);
    // The 10 px dot with its ring (r = 6): the corner starts where the 45° ray leaves it, 4 px out.
    const [x, y] = corner['position'] as number[];
    expect(x).toBeCloseTo(6 - 6 * Math.SQRT1_2 - 4, 6);
    expect(y).toBeCloseTo(x, 6);
  });
});
