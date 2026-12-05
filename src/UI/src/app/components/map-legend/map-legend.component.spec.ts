import { TestBed } from '@angular/core/testing';
import { indicatorScale, quantileScale, referenceScale } from '../../utils/color-scale';
import { withCoverageGaps } from '../../utils/coverage-gaps';
import { MapLegendComponent } from './map-legend.component';

describe('MapLegendComponent with coverage gaps (ADR-0027)', () => {
  const split = {
    measured: new Map(),
    gaps: new Set(['XX2', 'XX4']),
    labels: ['none mapped in OpenStreetMap'],
  };

  async function render(scale: ReturnType<typeof quantileScale>) {
    const fixture = TestBed.createComponent(MapLegendComponent);
    fixture.componentRef.setInput('scale', scale);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('adds a hatched entry with the flag’s label after “No data”', async () => {
    const el = await render(withCoverageGaps(quantileScale([1, 3, 5]), split));
    const items = [...el.querySelectorAll('li')].map((li) => li.textContent?.trim());
    expect(items.slice(-2)).toEqual(['No data', 'None mapped in OpenStreetMap']);
    expect(el.querySelector('li.gap .swatch.hatched')).not.toBeNull();
    // Classes are the measured values' only: they start at 1, not at the flagged zeros.
    expect(items[0]).toBe('1 – 3');
  });

  it('adds it to a better/worse legend too', async () => {
    const scale = referenceScale([1, 3, 5], {
      value: 3,
      label: 'Testland',
      direction: 'higher-is-better',
    });
    const el = await render(withCoverageGaps(scale, split));
    expect(el.querySelector('li.gap')?.textContent?.trim()).toBe('None mapped in OpenStreetMap');
  });

  it('has no such entry without gaps', async () => {
    const el = await render(quantileScale([1, 3, 5]));
    expect(el.querySelector('li.gap')).toBeNull();
  });
});

describe('MapLegendComponent with the distribution strip (roadmap D3)', () => {
  const values = new Map([
    ['XX1', 1],
    ['XX2', 3],
    ['XX3', 5],
  ]);

  async function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(MapLegendComponent);
    fixture.componentRef.setInput(
      'scale',
      referenceScale([1, 3, 5], { value: 3, label: 'Testland', direction: 'higher-is-better' }),
    );
    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('ends with the strip of the values shown and the selected place on it', async () => {
    const el = await render({
      values,
      places: 'regions',
      selectedId: 'XX3',
      selectedName: 'East',
      direction: 'higher-is-better',
    });
    const strip = el.querySelector('lx-distribution-strip')!;
    expect(strip).toBe(el.lastElementChild);
    expect(strip.querySelector('.key')?.textContent).toContain('East');
    expect(strip.querySelector('.words')?.textContent?.trim()).toBe('Better than 100% of regions');
  });

  it('shows no strip without the level’s places or with fewer than two values', async () => {
    expect((await render({ values })).querySelector('lx-distribution-strip')).toBeNull();
    const one = new Map([['XX1', 1]]);
    expect(
      (await render({ values: one, places: 'regions' })).querySelector('lx-distribution-strip'),
    ).toBeNull();
  });
});

describe('MapLegendComponent with indicator traits (ADR-0048, ADR-0046)', () => {
  const values = new Map([
    ['XX1', 1],
    ['XX2', 2],
    ['XX3', 1],
  ]);
  const national = { value: undefined, label: 'Testland' };

  async function render(scale: ReturnType<typeof quantileScale>) {
    const fixture = TestBed.createComponent(MapLegendComponent);
    fixture.componentRef.setInput('scale', scale);
    fixture.componentRef.setInput('values', values);
    fixture.componentRef.setInput('places', 'counties');
    fixture.componentRef.setInput('selectedId', 'XX1');
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists each category with its swatch and label in code order, its note once, and no strip', async () => {
    const scale = indicatorScale(
      [...values.values()],
      {
        sensitivity: 'civic',
        categories: [
          { code: 1, label: 'PSD' },
          { code: 2, label: 'Independent' },
        ],
      },
      national,
    );
    const el = await render(scale);
    const items = [...el.querySelectorAll('li')].map((li) => li.textContent?.trim());
    expect(items).toEqual(['PSD', 'Independent', 'No data']);
    expect(el.querySelectorAll('li .swatch')).toHaveLength(3);
    expect(el.querySelectorAll('p.note')).toHaveLength(1);
    expect(el.querySelector('p.note')?.textContent).toContain('not ranked');
    expect(el.querySelector('lx-distribution-strip')).toBeNull();
    expect(el.textContent).not.toMatch(/better|worse|higher than/i);
  });

  it('shows a sensitive number in classes without better/worse groups, its strip without a position', async () => {
    const scale = indicatorScale(
      [...values.values()],
      { sensitivity: 'identity', direction: 'higher-is-better' },
      { value: 1.5, label: 'Testland' },
    );
    const el = await render(scale);
    expect(el.querySelector('.group')).toBeNull();
    expect(el.querySelector('lx-distribution-strip')).not.toBeNull();
    expect(el.querySelector('lx-distribution-strip .words')).toBeNull();
    expect(el.querySelector('p.note')?.textContent).toContain('Self-declared');
  });
});
