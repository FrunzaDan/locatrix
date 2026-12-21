import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { KEY_EVENTS } from '../../../core/stores/key-events';
import { SparkDataset, SparklineComponent, SparkPoint } from './sparkline.component';

async function render(
  points: readonly SparkPoint[],
  unit = '',
  options: { dataset?: SparkDataset; notes?: boolean; ends?: boolean } = {},
): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(SparklineComponent);
  fixture.componentRef.setInput('points', points);
  fixture.componentRef.setInput('unit', unit);
  if (options.dataset) {
    fixture.componentRef.setInput('dataset', options.dataset);
  }
  if (options.notes !== undefined) {
    fixture.componentRef.setInput('notes', options.notes);
  }
  if (options.ends !== undefined) {
    fixture.componentRef.setInput('ends', options.ends);
  }
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

/** A dataset published per year whose catalog says "b" breaks the series and "p" is provisional. */
const ANNUAL: SparkDataset = {
  temporalResolution: 'annual',
  flags: [
    { code: 'b', label: 'break in time series', count: 1, seriesBreak: true },
    { code: 'p', label: 'provisional', count: 1 },
  ],
};

const xs = (polyline: Element) =>
  polyline
    .getAttribute('points')!
    .split(' ')
    .map((p) => Number(p.split(',')[0]));

describe('SparklineComponent', () => {
  it('draws the series hidden from screen readers and says its ends in words', async () => {
    const el = await render(
      [
        { period: '2015', value: 1200 },
        { period: '2020', value: 1000 },
        { period: '2024', value: 1450 },
      ],
      'EUR',
    );
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    const points = svg.querySelector('polyline')!.getAttribute('points')!.split(' ');
    expect(points).toHaveLength(3);
    // Oldest left, newest right; the lowest value at the bottom (largest y).
    const [x0, y0] = points[0].split(',').map(Number);
    const [x1, y1] = points[1].split(',').map(Number);
    const [x2, y2] = points[2].split(',').map(Number);
    expect(x0).toBeLessThan(x1);
    expect(x1).toBeLessThan(x2);
    expect(y1).toBeGreaterThan(y0);
    expect(y2).toBeLessThan(y0);
    expect(el.querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe(
      '2015: 1,200 EUR → 2024: 1,450 EUR',
    );
  });

  it('draws a flat series mid-way and one value as a mark only', async () => {
    const flat = await render([
      { period: '2023', value: 5 },
      { period: '2024', value: 5 },
    ]);
    const ys = flat
      .querySelector('polyline')!
      .getAttribute('points')!
      .split(' ')
      .map((p) => Number(p.split(',')[1]));
    expect(ys[0]).toBe(ys[1]);

    const one = await render([{ period: '2024', value: 7 }]);
    expect(one.querySelector('polyline')).toBeNull();
    expect(one.querySelector('circle.end')).not.toBeNull();
    expect(one.querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe('2024: 7');
  });

  it('breaks the line at a break flag with a tick and says it', async () => {
    const el = await render(
      [
        { period: '2019', value: 1, flag: null },
        { period: '2020', value: 2, flag: null },
        { period: '2021', value: 5, flag: 'b' },
        { period: '2022', value: 6, flag: null },
      ],
      '',
      { dataset: ANNUAL },
    );
    const lines = el.querySelectorAll('polyline');
    expect(lines).toHaveLength(2);
    const tick = el.querySelector('line.break')!;
    const x = Number(tick.getAttribute('x1'));
    expect(x).toBeGreaterThan(Math.max(...xs(lines[0])));
    expect(x).toBeLessThan(Math.min(...xs(lines[1])));
    expect(tick.querySelector('title')?.textContent).toBe(
      'Break in the series in 2021: break in time series',
    );
    expect(el.querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe(
      '2019: 1 → 2022: 6. Break in the series in 2021: break in time series',
    );
  });

  it('leaves a gap for a missing year, keeps its room and says it where asked', async () => {
    const el = await render(
      [
        { period: '2018', value: 1 },
        { period: '2019', value: 2 },
        { period: '2021', value: 3 },
        { period: '2022', value: 4 },
      ],
      '',
      { dataset: ANNUAL, notes: true, ends: false },
    );
    const lines = [...el.querySelectorAll('polyline')];
    expect(lines).toHaveLength(2);
    // Five slots (2018–2022): the gap is as wide as a year.
    const [a, b] = lines.map(xs);
    expect(b[0] - a[1]).toBeCloseTo(2 * (a[1] - a[0]), 0);
    expect(el.querySelector('.note')?.textContent?.trim()).toBe('No value for 2020');
    expect(el.querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe('No value for 2020');
  });

  it('draws a flagged value as a hollow point with its words, a lone value as a dot', async () => {
    const el = await render(
      [
        { period: '2018', value: 1 },
        { period: '2020', value: 2 },
        { period: '2021', value: 3, flag: 'p' },
      ],
      '',
      { dataset: ANNUAL },
    );
    expect(el.querySelectorAll('circle.dot')).toHaveLength(1);
    const hollow = el.querySelector('circle.flagged')!;
    expect(hollow.querySelector('title')?.textContent).toBe('Source flag in 2021: provisional');
    // The last value is flagged: its hollow point marks it, no filled end over it.
    expect(el.querySelector('circle.end')).toBeNull();
    expect(el.querySelector('.note')).toBeNull();
  });

  it('draws nothing without values', async () => {
    const el = await render([]);
    expect(el.querySelector('svg')).toBeNull();
  });
});

describe('SparklineComponent key events (ADR-0093)', () => {
  it('draws a faint dotted tick at an event in its period and says it in words', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: KEY_EVENTS,
          useValue: signal([
            {
              id: 'union',
              date: '2020-05-01',
              label: 'Joined the Union',
              icon: 'flag',
              sourceName: 'Union',
              sourceUrl: 'https://example.org/union',
            },
          ]),
        },
      ],
    });
    const el = await render(
      [
        { period: '2018', value: 1 },
        { period: '2019', value: 2 },
        { period: '2020', value: 3 },
        { period: '2021', value: 4 },
      ],
      '',
      { dataset: ANNUAL },
    );

    const tick = el.querySelector('line.event')!;
    const trace = xs(el.querySelector('polyline')!);
    expect(Number(tick.getAttribute('x1'))).toBe(trace[2]);
    expect(tick.querySelector('title')?.textContent).toContain('Joined the Union');
    expect(el.querySelector('.lx-visually-hidden')?.textContent).toContain('Joined the Union');
  });
});
