import { fitColumns, layoutCard, readCard, widestWord } from './card-image';
import { MeasureText } from './image-credits';

const measure: MeasureText = (text) => text.length * 7;

function card(): HTMLElement {
  const el = document.createElement('section');
  el.innerHTML = `
    <h3>Demography</h3>
    <button>Download image</button>
    <table>
      <caption><a href="#">Population</a></caption>
      <thead><tr>
        <th>Indicator</th><th class="num">Latest value</th><th>Trend</th>
        <th><span class="lx-visually-hidden">Map</span></th>
      </tr></thead>
      <tbody><tr>
        <th><span>Residents</span><span> Computed by Clar: a / b</span></th>
        <td class="num">1,200 <span class="lx-visually-hidden">hidden</span></td>
        <td><svg width="96" height="24"><polyline points="3,20 48,10" stroke="#123456"/><polyline points="70,8 93,4" stroke="#123456"/><circle class="end" cx="93" cy="4" r="2.5"/></svg><span class="lx-visually-hidden">2015 → 2024</span></td>
        <td class="map"><a href="#"><lx-icon>map</lx-icon></a></td>
      </tr></tbody>
    </table>`;
  return el;
}

describe('readCard', () => {
  it('reads the heading, caption, headers and cells as shown, leaving out hidden text and the map column', () => {
    const model = readCard(card());
    expect(model.title).toBe('Demography');
    expect(model.tables).toHaveLength(1);
    const [table] = model.tables;
    expect(table.caption).toBe('Population');
    expect(table.headers).toEqual(['Indicator', 'Latest value', 'Trend']);
    expect(table.numeric).toEqual([false, true, false]);
    expect(table.rows[0].map((c) => c.text)).toEqual([
      'Residents Computed by Clar: a / b',
      '1,200',
      '',
    ]);
  });

  it('reads a sparkline from its SVG, one run per line so a break stays a break', () => {
    const spark = readCard(card()).tables[0].rows[0][2].spark;
    expect(spark?.segments).toEqual([
      [
        [3, 20],
        [48, 10],
      ],
      [
        [70, 8],
        [93, 4],
      ],
    ]);
    expect(spark?.last).toEqual([93, 4]);
    expect(spark?.color).toBe('#123456');
  });
});

describe('readCard of a table with icons', () => {
  it('keeps the text of a cell whose only drawing is an icon', () => {
    const el = document.createElement('section');
    el.innerHTML = `
      <h3><span>What goes with GDP</span><span class="period">County</span></h3>
      <table>
        <thead><tr><th>Indicator</th><th class="num">ρ</th></tr></thead>
        <tbody><tr><td><svg><path d="M0 0"/></svg><a href="#">Beds per hospital</a></td><td>0.36</td></tr></tbody>
      </table>`;
    const model = readCard(el);
    expect(model.tables[0].rows[0]).toEqual([{ text: 'Beds per hospital' }, { text: '0.36' }]);
    expect(model.title).toBe('What goes with GDP · County');
  });
});

describe('layoutCard', () => {
  it('puts every text inside the width and gives a height that holds the last row', () => {
    const layout = layoutCard(readCard(card()), 600, measure);
    const texts = layout.items.filter((i) => i.kind === 'text');
    expect(texts.length).toBeGreaterThan(5);
    for (const item of texts) {
      const left = item.align === 'right' ? item.x - measure(item.text, item.style) : item.x;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(
        item.align === 'right' ? item.x : item.x + measure(item.text, item.style),
      ).toBeLessThanOrEqual(600);
    }
    expect(layout.items.some((i) => i.kind === 'spark')).toBe(true);
    for (const item of layout.items) {
      expect(item.y).toBeLessThan(layout.height);
    }
  });

  it('is taller in a narrow box where the text wraps', () => {
    const model = readCard(card());
    expect(layoutCard(model, 300, measure).height).toBeGreaterThan(
      layoutCard(model, 900, measure).height,
    );
  });

  it('never breaks a header word in the middle, even in a narrow box', () => {
    const model = readCard(card());
    for (const width of [300, 360, 420]) {
      const texts = layoutCard(model, width, measure).items.flatMap((i) =>
        i.kind === 'text' ? [i.text] : [],
      );
      for (const word of ['Indicator', 'Latest', 'value', 'Trend', 'Residents', 'Demography']) {
        expect(texts.some((t) => t.split(' ').includes(word))).toBe(true);
      }
    }
  });
});

describe('fitColumns', () => {
  it('raises a narrow column to its minimum and takes it back from the wide ones', () => {
    const widths = fitColumns([40, 160, 200], [80, 20, 20], 400);
    expect(widths[0]).toBe(80);
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(400);
    expect(widths[1]).toBeLessThan(160);
  });

  it('keeps the minimums when they do not fit', () => {
    expect(fitColumns([10, 10], [100, 100], 150)).toEqual([100, 100]);
  });

  it('measures the widest word', () => {
    expect(widestWord('a bbb cc', (t) => t.length)).toBe(3);
  });
});
