import { TestBed } from '@angular/core/testing';
import { provideEchartsCore } from 'ngx-echarts';
import {
  StripChartComponent,
  STRIP_ROW_PX,
  stripMedia,
  StripRow,
  stripOptions,
} from './strip-chart.component';

interface Series {
  readonly type: string;
  readonly data: (number[] | { id: string; value: [number, number]; group: string })[];
}
interface Options {
  readonly series: readonly Series[];
  readonly yAxis: {
    readonly inverse: boolean;
    readonly axisLabel: { formatter: (v: number) => string };
  };
  readonly tooltip: {
    formatter: (p: { data: { name: string; value: [number, number]; group: string } }) => string;
  };
}

const AXIS = { label: 'Money per inhabitant', unit: 'lei', decimals: 0 };
const ROWS: StripRow[] = [
  {
    key: 'a',
    label: 'A party with a very long registered name that goes on',
    color: '#d62b2b',
    points: [
      { id: 'RO_1', name: 'One', value: 10 },
      { id: 'RO_2', name: 'Two', value: 30 },
    ],
    stats: { n: 2, min: 10, q1: 15, median: 20, q3: 25, max: 30 },
  },
  {
    key: 'b',
    label: 'Other',
    color: '#5c5c5c',
    points: [{ id: 'RO_3', name: 'Three', value: 5 }],
    stats: { n: 1, min: 5, q1: 5, median: 5, q3: 5, max: 5 },
  },
];

/** The row label the media entry writes for a row. */
const label = (entry: { option: unknown }, row: number) =>
  (entry.option as Options).yAxis.axisLabel.formatter(row);

describe('StripChartComponent', () => {
  it('draws every place as a dot in its row, and a box and a median line per row', () => {
    const options = stripOptions(ROWS, AXIS, 'light', 'n') as unknown as Options;
    const [dots, ...lines] = options.series;
    expect(dots.type).toBe('scatter');
    expect(dots.data.length).toBe(3);
    const rowOf = (i: number) => (dots.data[i] as { value: [number, number] }).value[1];
    expect(Math.abs(Math.round(rowOf(0)))).toBe(0);
    expect(Math.round(rowOf(2))).toBe(1);
    expect(lines.length).toBe(4);
    expect(lines[0].data).toEqual([
      [15, -0.32],
      [25, -0.32],
      [25, 0.32],
      [15, 0.32],
      [15, -0.32],
    ]);
    expect(lines[1].data).toEqual([
      [20, -0.32],
      [20, 0.32],
    ]);
  });

  it('labels each row with its group and n, cut when long, first row at the top', () => {
    const options = stripOptions(ROWS, AXIS, 'light', 'n') as unknown as Options;
    expect(options.yAxis.inverse).toBe(true);
    expect(options.yAxis.axisLabel.formatter(0)).toBe('A party with a very long re… (n 2)');
    expect(options.yAxis.axisLabel.formatter(1)).toBe('Other (n 1)');
    expect(options.yAxis.axisLabel.formatter(0.5)).toBe('');
    const tip = options.tooltip.formatter({
      data: { name: 'One <b>', value: [10, 0], group: 'Other' },
    });
    expect(tip).toContain('One &lt;b&gt;');
    expect(tip).toContain('Money per inhabitant');
  });

  it('wraps the row labels and the axis name on a narrow chart, and puts them back on a wide one', () => {
    const name = 'Paid under the national programme in the year, as a share of the money allocated';
    const [narrow, wide] = stripMedia(name, ROWS, 'n');
    expect(narrow.query).toEqual({ maxWidth: 480 });
    expect(narrow.option).toMatchObject({
      xAxis: { name: 'Paid under the national\nprogramme in the year, as a…', splitNumber: 3 },
      yAxis: { axisLabel: { width: 112, overflow: 'truncate' } },
    });
    // Two lines of the label and one of the count: a fourth line would print over the next row.
    expect(label(narrow, 0)).toBe('A party with a\nvery long…\n(n 2)');
    expect(label(narrow, 1)).toBe('Other\n(n 1)');
    expect(wide.query).toBeUndefined();
    expect(wide.option).toMatchObject({
      xAxis: { name },
      yAxis: { axisLabel: { overflow: 'none' } },
    });
    expect(label(wide, 0)).toBe('A party with a very long re… (n 2)');
    expect(stripMedia('Money', ROWS, 'n').at(0)!.option).toMatchObject({
      xAxis: { name: 'Money' },
    });
  });

  it('grows with its rows', () => {
    TestBed.configureTestingModule({
      providers: [provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) })],
    });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    const fixture = TestBed.createComponent(StripChartComponent);
    fixture.componentRef.setInput('rows', ROWS);
    fixture.componentRef.setInput('axis', AXIS);
    fixture.detectChanges();
    const div = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.chart')!;
    expect(div.style.height).toBe(`${2 * STRIP_ROW_PX + 64}px`);
  });
});
