import { TestBed } from '@angular/core/testing';
import { ColorScale, indicatorScale, quantileScale } from '../../colour/color-scale';
import { withCoverageGaps } from '../../analytics/coverage-gaps';
import { CHART_INK } from '../../../core/theme/palette';
import { DistributionStripComponent } from './distribution-strip.component';

const values = new Map([
  ['XX1', 10],
  ['XX2', 20],
  ['XX3', 30],
  ['XX4', 40],
  ['XX5', 50],
]);

async function render(
  scale: ColorScale,
  inputs: Partial<{
    values: ReadonlyMap<string, number>;
    selectedId: string | null;
    selectedName: string;
    direction: 'higher-is-better' | 'lower-is-better';
  }> = {},
) {
  const fixture = TestBed.createComponent(DistributionStripComponent);
  fixture.componentRef.setInput('values', inputs.values ?? values);
  fixture.componentRef.setInput('scale', scale);
  fixture.componentRef.setInput('places', 'regions');
  fixture.componentRef.setInput('format', (v: number) => `${v} u`);
  for (const key of ['selectedId', 'selectedName', 'direction'] as const) {
    if (inputs[key] !== undefined) {
      fixture.componentRef.setInput(key, inputs[key]);
    }
  }
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

const national = (value: number) => ({ value, label: 'Testland' });

describe('DistributionStripComponent', () => {
  it('draws a tick per value in the scale’s colours, hidden from screen readers, with the range in words', async () => {
    const scale = indicatorScale([...values.values()], {}, national(30));
    const el = await render(scale);
    const plot = el.querySelector('.plot')!;
    expect(plot.getAttribute('aria-hidden')).toBe('true');
    const ticks = [...el.querySelectorAll<SVGPathElement>('path.tick')];
    const drawn = ticks.flatMap((t) => t.getAttribute('d')!.match(/M/g) ?? []);
    expect(drawn.length).toBe(5);
    // Colours come from the scale (palette), never a new value.
    for (const t of ticks) {
      expect(scale.classes.map((c) => c.color)).toContain(t.getAttribute('stroke')!);
    }
    expect(el.querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe(
      'Values of 5 regions, from 10 u to 50 u',
    );
  });

  it('draws the reference line and names it', async () => {
    const el = await render(indicatorScale([...values.values()], {}, national(25)));
    const line = el.querySelector('path.reference')!;
    expect(line.getAttribute('d')).toBe('M375 3V30');
    expect(line.getAttribute('stroke')).toBe(CHART_INK.primary);
    expect(el.querySelector('.key')?.textContent).toContain('Testland: 25 u');
  });

  it('marks the selected place with a shape and says where it sits', async () => {
    const el = await render(indicatorScale([...values.values()], {}, national(30)), {
      selectedId: 'XX4',
      selectedName: 'North',
    });
    expect(el.querySelector<HTMLElement>('.marker')!.style.left).toBe('75%');
    expect(el.querySelector('.marker .selected')).not.toBeNull();
    expect(el.querySelector('.key')?.textContent).toContain('North: 40 u');
    expect(el.querySelector('.words')?.textContent?.trim()).toBe('Higher than 75% of regions');
  });

  it('says better, never higher, for an indicator with a direction', async () => {
    const el = await render(
      indicatorScale([...values.values()], { direction: 'lower-is-better' }, national(30)),
      { selectedId: 'XX2', direction: 'lower-is-better' },
    );
    expect(el.querySelector('.words')?.textContent?.trim()).toBe('Better than 75% of regions');
  });

  it('leaves coverage gaps out of ticks and position, and marks no gap', async () => {
    const scale = withCoverageGaps(quantileScale([20, 30, 40, 50]), {
      measured: new Map(),
      gaps: new Set(['XX1']),
      labels: ['none mapped'],
    });
    const el = await render(scale, { selectedId: 'XX1' });
    const marks = [...el.querySelectorAll('path.tick')].flatMap(
      (t) => t.getAttribute('d')!.match(/M/g) ?? [],
    );
    expect(marks.length).toBe(4);
    expect(el.querySelector('.marker')).toBeNull();
    expect(el.querySelector('.words')).toBeNull();
    expect(el.querySelector('.lx-visually-hidden')?.textContent).toContain('Values of 4 regions');
  });

  it('draws far-out values compressed after a break, and says so in words', async () => {
    const skewed = new Map([...values, ['XX6', 10_000]]);
    const el = await render(quantileScale([...skewed.values()]), {
      values: skewed,
      selectedId: 'XX6',
    });
    expect(el.querySelector('path.break')).not.toBeNull();
    expect(el.querySelector('.note')?.textContent?.trim()).toBe(
      '1 above 50 u, at the right end on a compressed scale',
    );
    expect(el.querySelector<HTMLElement>('.marker')!.style.left).toBe('100%');
    expect(el.querySelector('.ends')?.textContent).toContain('10000 u');
  });
});
