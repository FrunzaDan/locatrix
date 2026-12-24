import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BuildIssue, BuildReport, BuildStepIssues } from '../../interfaces/build-report';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { FakeDataSource, provideFakeData } from '../../testing/fake-data-source';
import { provideChecks } from '../../testing/test-checks';
import { AdminComponent } from './admin.component';

const BUILT = '2026-01-01T00:00:00Z';

const MANY: BuildIssue[] = [
  {
    severity: 'warning',
    code: 'geo.unmatched',
    message: 'Row 1 matches no place',
    context: 'a.csv',
  },
  { severity: 'warning', code: 'geo.unmatched', message: 'Row 2 matches no place', context: null },
  { severity: 'info', code: 'source.edition', message: 'Edition 2024', context: null },
];

/** One step with its issues in the report, one with them in their own file. */
const REPORT: BuildReport = {
  schemaVersion: 5,
  generatedAt: BUILT,
  steps: [
    {
      id: 'xx-small',
      kind: 'dataset',
      status: 'partial',
      startedAt: BUILT,
      durationMs: 5,
      rowsRead: 1,
      rowsPublished: 1,
      issues: [
        { severity: 'error', code: 'value.invalid', message: 'Not a number', context: null },
      ],
    },
    {
      id: 'xx-big',
      kind: 'dataset',
      status: 'partial',
      startedAt: BUILT,
      durationMs: 5,
      rowsRead: 3,
      rowsPublished: 1,
      issues: [],
      issuesFile: 'build-report/xx-big.json',
      issueCounts: [
        { severity: 'warning', code: 'geo.unmatched', count: 2 },
        { severity: 'info', code: 'source.edition', count: 1 },
      ],
    },
  ],
};

const FILE_URL = `build-report/xx-big.json?v=${encodeURIComponent(BUILT)}`;
const FILE: BuildStepIssues = { schemaVersion: 5, id: 'xx-big', generatedAt: BUILT, issues: MANY };

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
}

async function render(
  files: Record<string, BuildStepIssues>,
): Promise<{ el: HTMLElement; source: FakeDataSource; fixture: ComponentFixture<AdminComponent> }> {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(), provideChecks(null), provideRouter([])],
  });
  const source = TestBed.inject(LocatrixDataSource) as FakeDataSource;
  source.reportValue = REPORT;
  source.stepIssuesValue = files;
  const fixture = TestBed.createComponent(AdminComponent);
  await settle(fixture);
  return { el: fixture.nativeElement as HTMLElement, source, fixture };
}

function stepButton(el: HTMLElement, id: string): HTMLButtonElement {
  const row = [...el.querySelectorAll('tbody tr')].find(
    (r) => r.querySelector('th code')?.textContent === id,
  );
  return row!.querySelector('button')!;
}

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
/** An issue's code, message and context, one space apart. */
const issueText = (li: Element | null) => [...(li?.children ?? [])].map(text).join(' ');

describe('AdminComponent build report', () => {
  it('counts the issues of a step kept in its own file without loading it', async () => {
    const { el, source } = await render({ [FILE_URL]: FILE });
    expect(text(stepButton(el, 'xx-big'))).toBe('2 warnings, 1 note');
    expect(text(stepButton(el, 'xx-small'))).toBe('1 error');
    const summary = text(el.querySelector('.summary'));
    expect(summary).toContain('× 1'); // the error
    expect(summary).toContain('× 2'); // the warnings
    expect(source.stepIssuesAsked).toEqual([]);
  });

  it("loads a step's issues file when the step is opened and lists every issue", async () => {
    const { el, source, fixture } = await render({ [FILE_URL]: FILE });
    stepButton(el, 'xx-big').click();
    await settle(fixture);
    expect(source.stepIssuesAsked).toEqual([FILE_URL]);
    const row = el.querySelector('tr.issues-row')!;
    const items = [...row.querySelectorAll('ul.issues li')].map(issueText);
    expect(items).toEqual([
      'geo.unmatched Row 1 matches no place a.csv',
      'geo.unmatched Row 2 matches no place',
      'source.edition Edition 2024',
    ]);
    // Closing and opening again does not fetch it twice.
    stepButton(el, 'xx-big').click();
    await settle(fixture);
    stepButton(el, 'xx-big').click();
    await settle(fixture);
    expect(source.stepIssuesAsked).toEqual([FILE_URL]);
  });

  it('lists the issues kept in the report without a request', async () => {
    const { el, source, fixture } = await render({});
    stepButton(el, 'xx-small').click();
    await settle(fixture);
    expect(issueText(el.querySelector('tr.issues-row ul.issues li'))).toBe(
      'value.invalid Not a number',
    );
    expect(source.stepIssuesAsked).toEqual([]);
  });

  it('says so when the file is missing or from another build, and retries when opened again', async () => {
    const { el, source, fixture } = await render({
      [FILE_URL]: { ...FILE, generatedAt: '2025-12-31T00:00:00Z' },
    });
    stepButton(el, 'xx-big').click();
    await settle(fixture);
    const row = el.querySelector('tr.issues-row')!;
    expect(row.querySelector('ul.issues')).toBeNull();
    expect(text(row)).toContain("The step's issues could not be loaded");
    source.stepIssuesValue = { [FILE_URL]: FILE };
    stepButton(el, 'xx-big').click();
    await settle(fixture);
    stepButton(el, 'xx-big').click();
    await settle(fixture);
    expect(el.querySelectorAll('tr.issues-row ul.issues li').length).toBe(3);
    expect(source.stepIssuesAsked).toEqual([FILE_URL, FILE_URL]);
  });
});
