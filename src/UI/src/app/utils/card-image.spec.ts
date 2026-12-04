import { layoutCard, readCard, visibleText } from './card-image';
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
        <th><span>Residents</span><span> Computed by Locatrix: a / b</span></th>
        <td class="num">1,200 <span class="lx-visually-hidden">hidden</span></td>
        <td><svg width="96" height="24"><polyline points="3,20 48,10 93,4" stroke="#123456"/><circle cx="93" cy="4" r="2.5"/></svg><span class="lx-visually-hidden">2015 → 2024</span></td>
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
      'Residents Computed by Locatrix: a / b',
      '1,200',
      '',
    ]);
  });

  it('reads a sparkline from its SVG', () => {
    const spark = readCard(card()).tables[0].rows[0][2].spark;
    expect(spark?.points).toEqual([
      [3, 20],
      [48, 10],
      [93, 4],
    ]);
    expect(spark?.last).toEqual([93, 4]);
    expect(spark?.color).toBe('#123456');
  });
});

describe('visibleText', () => {
  it('skips visually hidden text', () => {
    const el = document.createElement('p');
    el.innerHTML = 'a<span class="lx-visually-hidden">b</span>c';
    expect(visibleText(el).trim()).toBe('ac');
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
});
