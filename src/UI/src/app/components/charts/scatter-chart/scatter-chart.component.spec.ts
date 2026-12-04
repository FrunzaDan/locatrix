import { TestBed } from '@angular/core/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { ScatterChartComponent, ScatterPoint } from './scatter-chart.component';

interface ScatterDatum {
  readonly value: [number, number];
  readonly symbolSize?: number;
  readonly details?: string[];
  readonly itemStyle?: { readonly borderType?: string };
}
interface ChartOption {
  readonly xAxis: { readonly type: string };
  readonly yAxis: { readonly type: string };
  readonly series: { readonly type: string; readonly data: (ScatterDatum | number[])[] }[];
  readonly tooltip: { formatter: (p: { data: ScatterDatum & { name: string } }) => string };
}
/** The component's protected option (the chart itself never loads in jsdom). */
interface ChartInternals {
  options: () => ChartOption;
}

const AXIS = { label: 'A', unit: '', decimals: 0 };

function render(points: ScatterPoint[], inputs: Record<string, unknown> = {}): ChartOption {
  TestBed.configureTestingModule({
    providers: [provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) })],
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
    expect(option.tooltip.formatter({ data: { ...data[1], name: 'B' } })).toContain(
      '<br>Population, published: 1 in 2020',
    );
  });
});
