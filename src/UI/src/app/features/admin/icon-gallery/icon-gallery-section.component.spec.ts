import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { loadMoreIcons } from '../../../core/config/icon-loader';
import { Catalog } from '../../../interfaces/catalog';
import {
  provideFakeData,
  testCatalog,
  testDataset,
  testOverlay,
} from '../../../testing/fake-data-source';
import { ALL_ICONS } from './icon-gallery';
import { IconGallerySectionComponent } from './icon-gallery-section.component';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
}

const CATALOG: Catalog = {
  ...testCatalog([testDataset({ category: 'environment' })]),
  overlays: [testOverlay(), testOverlay({ id: 'xx-hospitals', title: 'Hospitals', style: {} })],
};

async function render(fragment: string | null) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(CATALOG),
      { provide: ActivatedRoute, useValue: { fragment: of(fragment) } },
    ],
  });
  await loadMoreIcons();
  const fixture = TestBed.createComponent(IconGallerySectionComponent);
  await settle(fixture);
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('IconGallerySectionComponent', () => {
  it('stays closed until its button is pressed', async () => {
    const { el, fixture } = await render(null);
    const button = el.querySelector('button')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('lx-icon-gallery')).toBeNull();
    button.click();
    await settle(fixture);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('lx-icon-gallery')).not.toBeNull();
    button.click();
    await settle(fixture);
    expect(el.querySelector('lx-icon-gallery')).toBeNull();
  });

  it('opens for a link to #icons and says first what needs a look', async () => {
    const { el } = await render('icons');
    const gallery = el.querySelector('lx-icon-gallery')!;
    expect(text(gallery.querySelector('h3'))).toBe('Needs a look (3)');
    expect([...gallery.querySelectorAll('.look li')].map(text)).toEqual([
      'Weather stations: Synoptic xx-stations: synoptic Drawn as plain points, as nothing names an icon.',
      'Weather stations: Climate xx-stations: climate Drawn as plain points, as nothing names an icon.',
      "Weather stations xx-stations Shows its category's icon in lists, as nothing names one of its own.",
    ]);
  });

  it('draws each sample in its own theme, whatever the page’s', async () => {
    const { el } = await render('icons');
    const row = el.querySelector('[data-overlay="xx-hospitals"] tr:last-child')!;
    const cells = [...row.querySelectorAll<HTMLElement>('td.sample')];
    expect(cells.map((c) => c.style.colorScheme)).toEqual(['light', 'dark']);
    const discs = cells.map((c) => c.querySelector<HTMLElement>('lx-map-marker')!.style.background);
    expect(discs[0]).not.toBe(discs[1]);
    expect(text(row)).toContain('local_hospital');
    expect(text(row)).toContain('By the word “hospital”');
  });

  it('draws every marker state in both themes, from the map’s own numbers', async () => {
    const { el } = await render('icons');
    const rows = [...el.querySelectorAll('lx-gallery-markers tbody tr')];
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) {
      expect(row.querySelectorAll('[data-sample-theme="light"] svg').length, text(row)).toBe(
        row.querySelectorAll('[data-sample-theme="dark"] svg').length,
      );
      expect(row.querySelector('svg circle, svg line'), text(row)).not.toBeNull();
    }
    expect(el.innerHTML).not.toContain('NaN');
  });

  it('finds an icon by what uses it and says how many are left', async () => {
    const { el, fixture } = await render('icons');
    expect(el.querySelectorAll('[data-icon]')).toHaveLength(ALL_ICONS.length);
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'pharmacy';
    input.dispatchEvent(new Event('input'));
    await settle(fixture);
    const found = [...el.querySelectorAll('[data-icon]')];
    expect(found.map((li) => li.getAttribute('data-icon'))).toContain('local_pharmacy');
    expect(text(el.querySelector('lx-gallery-icons [role=status]'))).toBe(
      `Icons shown: ${found.length} of ${ALL_ICONS.length}`,
    );
  });

  it('makes a category’s list of indicators when it is opened', async () => {
    const { el, fixture } = await render('icons');
    const fold = el.querySelector<HTMLDetailsElement>('[data-topics="environment"]')!;
    expect(fold.querySelector('.indicators')).toBeNull();
    fold.open = true;
    fold.dispatchEvent(new Event('toggle'));
    await settle(fixture);
    expect(text(fold.querySelector('.indicators'))).toBe('Population population');
  });

  it('shows each legend once per theme', async () => {
    const { el } = await render('icons');
    for (const tag of ['bivariate-legend', 'swatch-legend', 'kind-legend']) {
      expect(el.querySelectorAll(`lx-gallery-legends lx-${tag}`), tag).toHaveLength(2);
    }
    expect(el.querySelectorAll('lx-gallery-legends lx-map-legend')).toHaveLength(12);
  });
});
