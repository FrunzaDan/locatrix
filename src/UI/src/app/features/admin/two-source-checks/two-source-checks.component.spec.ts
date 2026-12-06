import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ChecksArtifact } from '../../../interfaces/checks';
import { provideFakeData } from '../../../testing/fake-data-source';
import { provideChecks, TEST_CHECKS } from '../../../testing/test-checks';
import { TwoSourceChecksComponent } from './two-source-checks.component';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
}

async function renderFixture(
  checks: ChecksArtifact | null = TEST_CHECKS,
): Promise<ComponentFixture<TwoSourceChecksComponent>> {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(), provideChecks(checks), provideRouter([])],
  });
  const fixture = TestBed.createComponent(TwoSourceChecksComponent);
  await settle(fixture);
  return fixture;
}

async function render(checks: ChecksArtifact | null = TEST_CHECKS): Promise<HTMLElement> {
  return (await renderFixture(checks)).nativeElement as HTMLElement;
}

describe('TwoSourceChecksComponent', () => {
  it("shows the country's findings with both sides, their periods and sources, and the summary", async () => {
    const el = await render();
    const articles = el.querySelectorAll('article.finding');
    expect(articles.length).toBe(1); // the other country's finding is left out
    const finding = articles[0];
    expect(finding.id).toBe('xx-schools');
    expect(finding.querySelector('h3')?.textContent).toContain('Schools: the register and the map');
    const sides = finding.querySelectorAll('.sides dd');
    expect(sides[0].textContent).toContain('Population');
    expect(sides[0].textContent).toContain('period 2024');
    expect(sides[0].textContent).toContain('Test statistics');
    expect(sides[1].textContent).toContain('Schools mapped + Kindergartens mapped');
    expect(sides[1].textContent).toContain('Mapped schools');
    expect(sides[1].textContent).toContain('period 2026');
    expect(sides[1].querySelector('a')?.getAttribute('href')).toBe('/datasets/xx-map');
    const summary = finding.querySelector('.summary')?.textContent ?? '';
    expect(summary).toContain('Region');
    expect(summary).toContain('Correlation r (for information only)');
    expect(summary).toContain('0.50');
  });

  it('lists each test with its count and a table of places with both values, linked to their pages', async () => {
    const el = await render();
    const headings = [...el.querySelectorAll('h4')].map((h) =>
      h.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(headings).toEqual([
      'Places where source B counts more than source A: 1 place',
      'Places where source A counts some and source B none: 0 places',
      'Places where source B counts some and source A none: 1 place',
    ]);
    const tables = el.querySelectorAll('table');
    expect(tables.length).toBe(2); // no table for a test without places
    expect(tables[0].querySelector('thead')?.textContent).toContain('Source A, 2024');
    expect(tables[0].querySelector('thead')?.textContent).toContain('Source B, 2026');
    const row = tables[0].querySelector('tbody tr')!;
    expect(row.querySelector('a')?.textContent).toBe('South');
    expect(row.querySelector('a')?.getAttribute('href')).toBe('/places/XX2');
    expect([...row.querySelectorAll('td')].map((td) => td.textContent?.trim())).toEqual(['0', '4']);
    expect(el.querySelector('.credits')).toBeNull(); // the test file has no credits
  });

  it('shows the first rows of a long test and the rest on request', async () => {
    const places = Array.from({ length: 25 }, (_, i) => ({ geoId: `P${i}`, a: i, b: i + 1 }));
    const [finding] = TEST_CHECKS.findings;
    const fixture = await renderFixture({
      ...TEST_CHECKS,
      findings: [{ ...finding, tests: [{ test: 'b-above-a', count: 25, places }] }],
      credits: {
        attribution: 'Source: Test office',
        sources: [],
        contents: [],
        disclaimer: 'As is.',
      },
    });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tbody tr').length).toBe(20);
    const button = el.querySelector<HTMLButtonElement>('button.more')!;
    expect(button.textContent).toContain('Show all 25 places');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.click();
    await settle(fixture);
    expect(el.querySelectorAll('tbody tr').length).toBe(25);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.textContent).toContain('Show fewer places');
    expect(el.querySelector('.credits')?.textContent).toContain('Source: Test office');
  });

  it('shows a notice when checks.json cannot be loaded', async () => {
    const el = await render(null);
    expect(el.querySelector('lx-view-state')?.textContent).toContain(
      'checks.json could not be loaded',
    );
    expect(el.querySelector('article')).toBeNull();
  });
});
