import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { TEST_CONFIG } from '../../../testing/fake-data-source';
import { SourceInfo } from '../../../interfaces/catalog';
import { CompositionBarComponent } from './composition-bar.component';

const source = {
  id: 'ins-census',
  name: 'Census 2021',
  publisher: 'INS',
  url: 'https://example.org',
  attribution: 'Source: INS, Census 2021',
  licence: {
    id: 'OGL-ROU-1.0',
    name: 'OGL-ROU-1.0',
    url: 'https://example.org/ogl',
    commercialUse: 'allowed',
  },
} as unknown as SourceInfo;

describe('CompositionBarComponent (ADR-0048 full bars)', () => {
  // The credit line draws the publisher's icon from the data folder.
  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [{ provide: APP_CONFIG, useValue: TEST_CONFIG }] }),
  );

  const parts = [
    { id: 'ro', label: 'Romanians', value: 600 },
    { id: 'hu', label: 'Hungarians', value: 300 },
    { id: 'nd', label: 'Not declared', value: null },
    { id: 'other', label: 'Other', value: 100 },
  ];

  async function render(total: number | null = 1000) {
    const fixture = TestBed.createComponent(CompositionBarComponent);
    fixture.componentRef.setInput('parts', parts);
    fixture.componentRef.setInput('total', total);
    fixture.componentRef.setInput('caption', 'Ethnicity, census 2021');
    fixture.componentRef.setInput('sources', [source]);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('draws every part with a value as one full bar, in catalog order, none singled out', async () => {
    const { el } = await render();
    const segments = [...el.querySelectorAll<HTMLElement>('.bar .segment')];
    expect(segments.map((s) => s.getAttribute('aria-label'))).toEqual([
      'Romanians: 600 (60.0% of the total, computed)',
      'Hungarians: 300 (30.0% of the total, computed)',
      'Other: 100 (10.0% of the total, computed)',
    ]);
    expect(segments.map((s) => s.style.width)).toEqual(['60%', '30%', '10%']);
    expect(segments.every((s) => !s.className.includes('highlight'))).toBe(true);
    // The key lists every part, the one without a value too.
    expect([...el.querySelectorAll('.key .label')].map((l) => l.textContent?.trim())).toEqual([
      'Romanians',
      'Hungarians',
      'Not declared',
      'Other',
    ]);
  });

  it('makes each segment reachable by keyboard and says its text when focused', async () => {
    const { el, fixture } = await render();
    const first = el.querySelector<HTMLElement>('.bar .segment')!;
    expect(first.tabIndex).toBe(0);
    first.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    expect(el.querySelector('.focus-line')?.textContent).toContain('Romanians: 600');
  });

  it('holds the counts and computed shares in a table for screen readers, and credits the source', async () => {
    const { el } = await render();
    const table = el.querySelector('.lx-visually-hidden table')!;
    expect(table.querySelector('caption')?.textContent?.trim()).toBe('Ethnicity, census 2021');
    expect([...table.querySelectorAll('thead th')].map((t) => t.textContent?.trim())).toEqual([
      'Part',
      'Count',
      'Share of the total (computed)',
    ]);
    const cells = [...table.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('th, td')].map((c) => c.textContent?.trim()),
    );
    expect(cells[1]).toEqual(['Hungarians', '300', '30.0%']);
    expect(cells[2]).toEqual(['Not declared', 'no value', '–']);
    expect(el.querySelector('.note')?.textContent).toContain('computed by Clar');
    expect(el.querySelector('lx-source-attribution')?.textContent).toContain(
      'Source: INS, Census 2021',
    );
  });

  it('shows no shares without the source total', async () => {
    const { el } = await render(null);
    expect(el.querySelectorAll('table thead th')).toHaveLength(2);
    expect(el.querySelector('.note')).toBeNull();
  });

  it('draws no bar and speaks of no shares when the total is 0', async () => {
    const fixture = TestBed.createComponent(CompositionBarComponent);
    fixture.componentRef.setInput('parts', [
      { id: 'a', label: 'Hotels', value: 0 },
      { id: 'b', label: 'Motels', value: 0 },
    ]);
    fixture.componentRef.setInput('total', 0);
    fixture.componentRef.setInput('caption', 'Units (2026)');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bar')).toBeNull();
    expect(el.querySelectorAll('.key li')).toHaveLength(2);
    expect(el.querySelector('.note')?.textContent?.trim().replace(/\s+/g, ' ')).toBe('Total: 0.');
  });
});
