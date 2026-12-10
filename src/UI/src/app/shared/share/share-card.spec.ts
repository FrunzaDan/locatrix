import {
  CARD_SIZE,
  CardContext,
  clampLines,
  drawShareCard,
  ellipsize,
  fitText,
  layoutShareCard,
  ShareCardModel,
} from './share-card';

/** Every character is 10 px wide at 20 px; the font size scales it. */
const measure = (text: string, font: string): number =>
  text.length * 0.5 * Number(/(\d+)px/.exec(font)?.[1] ?? 20);
const plain = (text: string): number => text.length * 10;

const MODEL: ShareCardModel = {
  siteName: 'Locatrix',
  title: 'Cluj-Napoca',
  subtitle: 'Municipality in Cluj',
  values: [
    { label: 'Population', value: '286,598 people', period: '2024', source: 'INS' },
    { label: 'Unemployment', value: '2.1 %', period: 'March 2024', source: 'ANOFM' },
  ],
  credits:
    'Sources: INS (OGL-ROU-1.0); ANOFM (OGL-ROU-1.0). Not affiliated with the data publishers.',
  address: 'https://example.org/en/places/RO_1',
};

describe('ellipsize', () => {
  it('leaves a text that fits and cuts one that does not, ending in an ellipsis within the width', () => {
    expect(ellipsize('short', 100, plain)).toBe('short');
    const cut = ellipsize('a very long place name', 100, plain);
    expect(cut.endsWith('…')).toBe(true);
    expect(plain(cut)).toBeLessThanOrEqual(100);
    expect(cut.length).toBeGreaterThan(3);
  });

  it('gives only the ellipsis when not even one letter fits', () => {
    expect(ellipsize('wide', 5, plain)).toBe('…');
  });
});

describe('fitText', () => {
  it('takes the largest size that fits', () => {
    const m = (t: string, size: number) => t.length * size * 0.5;
    expect(fitText('abcdefghij', 300, [60, 40, 30], m)).toEqual({ size: 60, text: 'abcdefghij' });
    expect(fitText('abcdefghij', 250, [60, 40, 30], m)).toEqual({ size: 40, text: 'abcdefghij' });
  });

  it('keeps the smallest size and ellipsizes when nothing fits', () => {
    const m = (t: string, size: number) => t.length * size * 0.5;
    const fitted = fitText('abcdefghijklmnop', 100, [60, 40, 30], m);
    expect(fitted.size).toBe(30);
    expect(fitted.text.endsWith('…')).toBe(true);
    expect(m(fitted.text, 30)).toBeLessThanOrEqual(100);
  });
});

describe('clampLines', () => {
  it('wraps and ends the last allowed line with an ellipsis', () => {
    const lines = clampLines('one two three four five six seven', 80, 2, plain);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
    expect(lines.every((l) => plain(l) <= 80)).toBe(true);
  });

  it('keeps all lines when they are few enough', () => {
    expect(clampLines('one two', 80, 2, plain)).toEqual(['one two']);
  });
});

describe('layoutShareCard', () => {
  const pieces = layoutShareCard(MODEL, measure, 'sans-serif');
  const texts = pieces.flatMap((p) => (p.kind === 'text' ? [p] : []));

  it('puts every value with its period and source, the credits and the address on the card', () => {
    const all = texts.map((t) => t.text);
    expect(all).toContain('286,598 people');
    expect(all).toContain('2024 · INS');
    expect(all).toContain('March 2024 · ANOFM');
    expect(all).toContain('Locatrix');
    expect(all).toContain('Cluj-Napoca');
    expect(all).toContain('https://example.org/en/places/RO_1');
    expect(all.join(' ')).toContain('OGL-ROU-1.0');
  });

  it('keeps every text inside the card', () => {
    for (const t of texts) {
      const width = measure(t.text, t.font);
      expect(t.x + width).toBeLessThanOrEqual(CARD_SIZE.width);
      expect(t.y).toBeLessThan(CARD_SIZE.height);
    }
  });

  it('shrinks and then cuts a long title instead of running off the card', () => {
    const long = layoutShareCard({ ...MODEL, title: 'X'.repeat(120) }, measure, 'sans-serif');
    const title = long.find((p) => p.kind === 'text' && p.y === 80);
    expect(title && title.kind === 'text' && title.text.endsWith('…')).toBe(true);
  });

  it('draws the rectangles and the texts, top-aligned, in the colours it laid out', () => {
    const calls: string[] = [];
    const ctx: CardContext = {
      fillStyle: '',
      font: '',
      textBaseline: 'alphabetic',
      fillRect: (x, y, w, h) => calls.push(`rect ${x},${y},${w},${h} ${String(ctx.fillStyle)}`),
      fillText: (t, x, y) => calls.push(`text ${t} ${x},${y} ${ctx.font} ${String(ctx.fillStyle)}`),
    };
    drawShareCard(ctx, pieces);
    expect(ctx.textBaseline).toBe('top');
    expect(calls[0]).toBe(`rect 0,0,${CARD_SIZE.width},${CARD_SIZE.height} #ffffff`);
    expect(calls.filter((c) => c.startsWith('text')).length).toBe(texts.length);
    expect(calls.some((c) => c.includes('Cluj-Napoca') && c.includes('#191919'))).toBe(true);
  });
});
