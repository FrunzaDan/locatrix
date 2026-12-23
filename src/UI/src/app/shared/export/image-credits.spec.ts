import { ColorScale } from '../colour/color-scale';
import {
  chartSnapshot,
  FOOTER_METRICS,
  fitScale,
  footerLines,
  MAX_IMAGE_HEIGHT,
  ImageFooter,
  isImageTarget,
  layoutFooter,
  legendEntries,
  MeasureText,
  wrapText,
} from './image-credits';

/** Every character is 10 px wide, whatever the style. */
const measure: MeasureText = (text) => text.length * 10;

const scale: ColorScale = {
  classes: [
    { color: '#111111', from: 0, to: 9 },
    { color: '#222222', from: 10, to: 20 },
  ],
  noDataColor: '#b0b0b0',
  colorFor: () => '#111111',
};

const footer: ImageFooter = {
  title: 'Population, 2024, by county',
  scale,
  format: (v) => `${v} p`,
  computed: false,
  notes: [],
  attributions: ['INS TEMPO', 'Eurostat'],
  disclaimer: 'Data as published.',
};

describe('wrapText', () => {
  it('breaks at spaces so no line is wider than the width', () => {
    const lines = wrapText('aaa bbb ccc ddd', 70, (t) => t.length * 10);
    expect(lines).toEqual(['aaa bbb', 'ccc ddd']);
  });

  it('cuts a word that is wider than the line', () => {
    const lines = wrapText('abcdefghij', 40, (t) => t.length * 10);
    expect(lines.join('')).toBe('abcdefghij');
    expect(lines.every((l) => l.length <= 4)).toBe(true);
  });

  it('gives no lines for blank text', () => {
    expect(wrapText('   ', 100, (t) => t.length)).toEqual([]);
  });
});

describe('legendEntries', () => {
  it('lists each class with its range and the no-data swatch last', () => {
    const entries = legendEntries(footer);
    expect(entries.map((e) => e.label.slice(0, 4))).toEqual(['0 p ', '10 p', 'No d']);
    expect(entries.at(-1)?.color).toBe('#b0b0b0');
  });

  it('prints a categorical class by its label (ADR-0048)', () => {
    const categories: ColorScale = {
      ...scale,
      classes: [
        { color: '#111111', from: 1, to: 1, label: 'PSD' },
        { color: '#222222', from: 2, to: 2, label: 'Independent' },
      ],
      categorical: true,
    };
    expect(legendEntries({ ...footer, scale: categories }).map((e) => e.label)).toEqual([
      'PSD',
      'Independent',
      'No data',
    ]);
  });

  it('is empty for a chart', () => {
    expect(legendEntries({ ...footer, scale: undefined })).toEqual([]);
  });
});

describe('footerLines', () => {
  it('says the title, legend, sources, basemap and disclaimer in order', () => {
    const lines = footerLines(footer, ' © Basemap   authors ').map((l) => l.text);
    expect(lines[0]).toBe('Population, 2024, by county');
    expect(lines[1]).toContain('0 p – 9 p');
    expect(lines[2]).toContain('INS TEMPO; Eurostat');
    expect(lines[3]).toContain('© Basemap authors');
    expect(lines[4]).toBe('Data as published.');
  });

  it('adds "computed" and its notes only for computed values', () => {
    const plain = footerLines(footer).map((l) => l.text);
    const computed = footerLines({ ...footer, computed: true, notes: ['(b - a) / a'] }).map(
      (l) => l.text,
    );
    expect(plain.some((t) => /computed/i.test(t))).toBe(false);
    expect(computed.some((t) => /computed/i.test(t))).toBe(true);
    expect(computed).toContain('(b - a) / a');
  });

  it('says the sensitivity note and money basis of the values, computed or not (ADR-0048, ADR-0046)', () => {
    const lines = footerLines({
      ...footer,
      scale: { ...scale, notes: ['Paid in the period'] },
      caveats: ['Shaded band: 10th–90th percentile of the models'],
    }).map((l) => l.text);
    expect(lines.slice(2, 4)).toEqual([
      'Paid in the period',
      'Shaded band: 10th–90th percentile of the models',
    ]);
    expect(lines).toContain('Data as published.');
  });

  it('skips the legend for a chart and the sources when there are none', () => {
    const lines = footerLines({ ...footer, scale: undefined, attributions: [] }).map((l) => l.text);
    expect(lines).toEqual(['Population, 2024, by county', 'Data as published.']);
  });
});

describe('fitScale', () => {
  it('keeps the scale of an image within the height limit and lowers it for a tall one', () => {
    expect(fitScale(1000, 2)).toBe(2);
    expect(fitScale(2048, 2)).toBe(2);
    const scale = fitScale(6931, 2);
    expect(scale).toBeLessThan(1);
    expect(6931 * scale).toBeCloseTo(MAX_IMAGE_HEIGHT);
  });

  it('says in the footer that the image was reduced, and only then', () => {
    expect(
      footerLines(footer)
        .map((l) => l.text)
        .join('\n'),
    ).not.toContain('reduced');
    const lines = footerLines(footer, '', 0.59).map((l) => l.text);
    expect(lines.some((t) => t.includes('reduced to 59 % of its full size'))).toBe(true);
    expect(lines.some((t) => t.includes('4,096 pixels'))).toBe(true);
  });
});

describe('layoutFooter', () => {
  it('keeps every item inside the width and the height covers the last line', () => {
    const width = 400;
    const layout = layoutFooter(footer, width, measure, 'Map data from somewhere long enough');
    for (const item of layout.items) {
      expect(item.x).toBeGreaterThanOrEqual(FOOTER_METRICS.padding);
      if (item.kind === 'text') {
        expect(item.x + measure(item.text, item.style)).toBeLessThanOrEqual(width);
        expect(item.y + FOOTER_METRICS[item.style].line).toBeLessThanOrEqual(layout.height);
      }
    }
  });

  it('draws one swatch per legend entry and wraps the legend rows when narrow', () => {
    const wide = layoutFooter(footer, 800, measure);
    const narrow = layoutFooter(footer, 150, measure);
    const swatches = (l: typeof wide) => l.items.filter((i) => i.kind === 'swatch');
    expect(swatches(wide)).toHaveLength(3);
    expect(new Set(swatches(wide).map((s) => s.y)).size).toBe(1);
    expect(new Set(swatches(narrow).map((s) => s.y)).size).toBeGreaterThan(1);
  });

  it('is taller when the text wraps onto more lines', () => {
    expect(layoutFooter(footer, 200, measure).height).toBeGreaterThan(
      layoutFooter(footer, 2000, measure).height,
    );
  });

  it('has no swatches for a chart', () => {
    const layout = layoutFooter({ ...footer, scale: undefined }, 400, measure);
    expect(layout.items.some((i) => i.kind === 'swatch')).toBe(false);
  });
});

describe('the layers of a map image', () => {
  const layers: ImageFooter['layers'] = [
    { title: 'Dams', marks: [{ shape: 'disc', color: '#111111', icon: 'water_drop' }] },
    {
      title: 'Stops',
      marks: [
        { shape: 'disc', color: '#222222', icon: 'tram', label: 'Tram' },
        { shape: 'line', color: '#333333', label: 'Route' },
      ],
      notes: ['kinds shown: 2 of 3'],
    },
  ];

  it('are said after the legend, kind by kind', () => {
    const lines = footerLines({ ...footer, layers }).map((l) => l.text);
    expect(lines.slice(2, 5)).toEqual(['Dams', 'Stops: Tram; Route', 'kinds shown: 2 of 3']);
  });

  it('are drawn with their marks, each beside its words, above the sources', () => {
    const { items, height } = layoutFooter({ ...footer, layers }, 600, measure);
    const marks = items.filter((i) => i.kind === 'mark');
    expect(marks.map((i) => i.mark.color)).toEqual(['#111111', '#222222', '#333333']);
    const textAt = (text: string) => items.find((i) => i.kind === 'text' && i.text === text)!;
    expect(textAt('Dams').y).toBe(marks[0].y);
    expect(textAt('Tram').x).toBeGreaterThan(marks[1].x);
    const sources = items.find((i) => i.kind === 'text' && i.text.startsWith('Sources'))!;
    expect(sources.y).toBeGreaterThan(textAt('kinds shown: 2 of 3').y);
    expect(height).toBeGreaterThan(layoutFooter(footer, 600, measure).height);
  });

  it('wrap a label that is wider than the image', () => {
    const label = 'Rings are larger for a stronger earthquake and fainter when older';
    const long = [
      { title: 'Quakes', marks: [{ shape: 'ring', color: '#111111', label } as const] },
    ];
    const { items } = layoutFooter({ ...footer, layers: long }, 300, measure);
    for (const item of items) {
      if (item.kind === 'text') {
        expect(item.x + measure(item.text, item.style)).toBeLessThanOrEqual(300);
      }
    }
    // No two lines on top of each other.
    const lines = items.filter((i) => i.kind === 'text').map((i) => `${i.x}:${i.y}`);
    expect(new Set(lines).size).toBe(lines.length);
  });
});

describe('chartSnapshot', () => {
  it('asks the chart for a white PNG at twice the pixel ratio and keeps its size', () => {
    const snapshot = chartSnapshot({
      getDataURL: (o) => `data:${o.type};${o.pixelRatio};${o.backgroundColor}`,
      getWidth: () => 300,
      getHeight: () => 200,
    });
    expect(snapshot).toEqual({ dataUrl: 'data:png;2;#ffffff', width: 300, height: 200 });
  });

  it('throws while the chart is not drawn', () => {
    expect(() => chartSnapshot(null)).toThrow();
  });
});

describe('isImageTarget', () => {
  it('accepts an object that can draw itself and nothing else', () => {
    expect(isImageTarget({ exportImage: () => Promise.reject(new Error('x')) })).toBe(true);
    expect(isImageTarget(document.createElement('div'))).toBe(false);
    expect(isImageTarget(null)).toBe(false);
  });
});
