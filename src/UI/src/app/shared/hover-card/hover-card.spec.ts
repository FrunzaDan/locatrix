import {
  clampShare,
  hoverCardHtml,
  renderHoverCard,
  appendTrend,
  shareOf,
  trendPath,
} from './hover-card';

describe('hover card', () => {
  it('places a value between the lowest and the highest, clamped to the bar', () => {
    expect(shareOf(5, 0, 10)).toBe(0.5);
    expect(shareOf(-3, 0, 10)).toBe(0);
    expect(shareOf(30, 0, 10)).toBe(1);
    // All values equal: the middle, never a division by zero.
    expect(shareOf(4, 4, 4)).toBe(0.5);
    expect(clampShare(Number.NaN)).toBe(0);
  });

  it('draws a trend through finite values and nothing for fewer than two', () => {
    expect(trendPath([1], 100, 20)).toBe('');
    expect(trendPath([1, Number.NaN], 100, 20)).toBe('');
    expect(trendPath([0, 10], 100, 20)).toBe('M0.0,20.0 L100.0,0.0');
    // A flat series sits in the middle.
    expect(trendPath([3, 3, 3], 100, 20)).toBe('M0.0,10.0 L50.0,10.0 L100.0,10.0');
  });

  it('writes every part as text, so no name is read as markup', () => {
    const card = renderHoverCard({
      title: '<img src=x onerror=alert(1)>',
      subtitle: 'Sibiu',
      lines: ['Population: 15,000'],
      positions: [{ share: 0.25, reference: 0.5, low: '100', high: '900' }],
      rank: '12th highest of 42',
      hint: 'Click for its details',
    });
    expect(card.querySelector('img')).toBeNull();
    expect(card.querySelector('.lx-hc-title')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(card.querySelector('.lx-hc-sub')?.textContent).toBe('Sibiu');
    expect((card.querySelector('.lx-hc-mark') as HTMLElement).style.left).toBe('25%');
    expect((card.querySelector('.lx-hc-ref') as HTMLElement).style.left).toBe('50%');
    expect(card.querySelector('.lx-hc-rank')?.textContent).toBe('12th highest of 42');
    expect(hoverCardHtml({ title: 'a<b', lines: [] })).toContain('a&lt;b');
  });

  it('leaves out what it is not given: no bar, rank, trend or hint', () => {
    const card = renderHoverCard({ title: 'Cluj', lines: ['Sensitive: 3'] });
    expect(card.querySelector('.lx-hc-pos, .lx-hc-rank, .lx-hc-trend, .lx-hc-hint')).toBeNull();
  });

  it('adds a trend later, before the hint, and replaces it on a second call', () => {
    const card = renderHoverCard({ title: 'Cluj', lines: [], hint: 'Click' });
    appendTrend(card, { values: [1, 2, 3], label: '2022–2024' });
    appendTrend(card, { values: [3, 2], label: '2023–2024' });
    const trends = card.querySelectorAll('.lx-hc-trend');
    expect(trends.length).toBe(1);
    expect(trends[0].textContent).toBe('2023–2024');
    expect(card.lastElementChild?.className).toBe('lx-hc-hint');
    // Too short to draw: nothing added.
    const bare = renderHoverCard({ title: 'Alba', lines: [] });
    appendTrend(bare, { values: [1], label: '2024' });
    expect(bare.querySelector('.lx-hc-trend')).toBeNull();
  });
});
