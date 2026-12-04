import { TestBed } from '@angular/core/testing';
import { SparklineComponent, SparkPoint } from './sparkline.component';

async function render(points: readonly SparkPoint[], unit = ''): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(SparklineComponent);
  fixture.componentRef.setInput('points', points);
  fixture.componentRef.setInput('unit', unit);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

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
    expect(one.querySelector('circle')).not.toBeNull();
    expect(one.querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe('2024: 7');
  });

  it('draws nothing without values', async () => {
    const el = await render([]);
    expect(el.querySelector('svg')).toBeNull();
  });
});
