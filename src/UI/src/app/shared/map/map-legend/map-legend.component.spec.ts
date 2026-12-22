import { TestBed } from '@angular/core/testing';
import { indicatorScale, quantileScale, referenceScale } from '../../colour/color-scale';
import { withCoverageGaps } from '../../analytics/coverage-gaps';
import { LegendHover, MapLegendComponent } from './map-legend.component';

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

describe('MapLegendComponent hover and focus (classHover)', () => {
  async function render(scale: ReturnType<typeof quantileScale>) {
    const fixture = TestBed.createComponent(MapLegendComponent);
    fixture.componentRef.setInput('scale', scale);
    const said: (LegendHover | null)[] = [];
    fixture.componentInstance.classHover.subscribe((h) => said.push(h));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const items = () => [...el.querySelectorAll<HTMLElement>('[data-legend-item]')];
    return { fixture, el, said, items };
  }

  it('says the class under the pointer once, and null when the pointer leaves', async () => {
    const { fixture, el, said, items } = await render(quantileScale([1, 2, 3, 4, 5, 6]));
    const first = fixture.componentInstance.scale().classes[0];
    items()[0].dispatchEvent(new MouseEvent('mouseenter'));
    items()[0].dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    expect(said).toEqual([{ kind: 'class', index: 0, from: first.from, to: first.to }]);
    expect(items()[0].classList).toContain('hot');
    el.dispatchEvent(new MouseEvent('mouseleave'));
    await fixture.whenStable();
    expect(said.at(-1)).toBeNull();
    expect(items()[0].classList).not.toContain('hot');
  });

  it('says how many places of the map fall in the entry pointed at (hover wave, idea 2)', async () => {
    const scale = quantileScale([1, 2, 3, 4, 5, 6]);
    const { fixture, el, items } = await render(scale);
    const values = new Map([1, 2, 3, 4, 5, 6].map((v) => [`p${v}`, v]));
    fixture.componentRef.setInput('values', values);
    await fixture.whenStable();
    const count = () => el.querySelector('[data-legend-count]')?.textContent?.trim();
    expect(count()).toBeUndefined();
    items()[0].dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    const inFirst = [...values.values()].filter(
      (v) => scale.colorFor(v) === scale.classes[0].color,
    ).length;
    expect(count()).toBe(inFirst === 1 ? '1 place here' : `${inFirst} places here`);
    // "No data": tiled boundaries do not say how many places have none, so no count.
    items().at(-1)!.dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    expect(count()).toBeUndefined();
  });

  it('counts and draws each map of a legend shared by two', async () => {
    const scale = quantileScale([1, 2, 3, 4, 5, 6]);
    const { fixture, el, items } = await render(scale);
    const side = (label: string, values: number[]) => ({
      label,
      values: new Map(values.map((v, i) => [`p${i}`, v])),
      scale,
    });
    fixture.componentRef.setInput('places', 'counties');
    fixture.componentRef.setInput('sides', [side('2012', [1, 1]), side('2024', [5, 6])]);
    await fixture.whenStable();
    items()[0].dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    const counts = [...el.querySelectorAll('[data-legend-count]')].map((p) =>
      p.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(counts).toEqual(['2012: 2 places here', '2024: No place here']);
    expect(el.querySelectorAll('lx-distribution-strip').length).toBe(2);
    expect([...el.querySelectorAll('.side')].map((p) => p.textContent)).toEqual(['2012', '2024']);
  });

  it('says "no data" and the coverage gaps too', async () => {
    const scale = withCoverageGaps(quantileScale([1, 3, 5]), {
      measured: new Map(),
      gaps: new Set(['XX2']),
      labels: ['none mapped in OpenStreetMap'],
    });
    const { said, items } = await render(scale);
    const all = items();
    all.at(-2)!.dispatchEvent(new MouseEvent('mouseenter'));
    all.at(-1)!.dispatchEvent(new MouseEvent('mouseenter'));
    expect(said).toEqual([{ kind: 'noData' }, { kind: 'gap' }]);
  });

  it('is one tab stop; arrows, Home and End move the focus, which says the class', async () => {
    const { fixture, said, items } = await render(quantileScale([1, 2, 3, 4, 5, 6]));
    document.body.appendChild(fixture.nativeElement);
    try {
      expect(items().filter((i) => i.tabIndex === 0)).toHaveLength(1);
      items()[0].focus();
      items()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await fixture.whenStable();
      expect(document.activeElement).toBe(items()[1]);
      expect(said.at(-1)).toMatchObject({ kind: 'class', index: 1 });
      // The tab stop follows the focus.
      expect(items()[1].tabIndex).toBe(0);
      expect(items()[0].tabIndex).toBe(-1);
      items()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      expect(document.activeElement).toBe(items().at(-1));
      expect(said.at(-1)).toEqual({ kind: 'noData' });
      items()
        .at(-1)!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      expect(document.activeElement).toBe(items()[0]);
    } finally {
      fixture.nativeElement.remove();
    }
  });

  it('starts the tab stop at the first class drawn in a better/worse legend', async () => {
    const scale = referenceScale([1, 2, 3, 4, 5, 6], {
      value: 3,
      label: 'Testland',
      direction: 'higher-is-better',
    });
    const { items } = await render(scale);
    expect(items()[0].tabIndex).toBe(0);
    expect(
      items()
        .slice(1)
        .every((i) => i.tabIndex === -1),
    ).toBe(true);
  });
});

describe('MapLegendComponent with a cited target (ADR-0057)', () => {
  it('names the target, links its act and keeps the national value in words', async () => {
    const fixture = TestBed.createComponent(MapLegendComponent);
    fixture.componentRef.setInput(
      'scale',
      indicatorScale(
        [60, 70, 80],
        {
          direction: 'higher-is-better',
          aggregation: 'none',
          reference: {
            value: 78,
            label: 'EU-wide 2030 target',
            citation: 'COM(2021) 102',
            url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52021DC0102',
            inForceFrom: 2030,
          },
        },
        { value: 69, label: 'Testland' },
        '2024',
      ),
    );
    fixture.componentRef.setInput('format', (v: number) => `${v} %`);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.reference')?.textContent?.trim()).toBe('EU-wide 2030 target: 78 %');
    const link = el.querySelector<HTMLAnchorElement>('[data-cited-reference] a');
    expect(link?.textContent?.trim()).toBe('COM(2021) 102');
    expect(link?.href).toContain('eur-lex.europa.eu');
    const text = el.textContent ?? '';
    expect(text).toContain('Testland: 69 %');
    expect(text).toContain('Applies from 2030');
    expect(text).toContain('Below the EU-wide 2030 target');
    expect(el.querySelector('.group .lx-verdict-worse')).toBeNull();
  });
});
