import { BuildReport, BuildStepIssues, BuildStepResult } from '../../interfaces/build-report';
import {
  checkedIssues,
  issueGroups,
  issueTotal,
  severityCounts,
  stepIssuesUrl,
} from './step-issues';

const BUILT = '2026-01-01T00:00:00Z';
const STEP: BuildStepResult = {
  id: 'xx-big',
  kind: 'dataset',
  status: 'partial',
  startedAt: BUILT,
  durationMs: 1,
  rowsRead: 1,
  rowsPublished: 1,
  issues: [],
  issuesFile: 'build-report/xx-big.json',
  issueCounts: [
    { severity: 'warning', code: 'geo.unmatched', count: 2 },
    { severity: 'info', code: 'source.edition', count: 1 },
  ],
};
const REPORT: BuildReport = { generatedAt: BUILT, steps: [STEP] };
const FILE: BuildStepIssues = {
  schemaVersion: 4,
  id: 'xx-big',
  generatedAt: BUILT,
  issues: [
    { severity: 'warning', code: 'geo.unmatched', message: 'a', context: null },
    { severity: 'info', code: 'source.edition', message: 'b', context: null },
    { severity: 'warning', code: 'geo.unmatched', message: 'c', context: null },
  ],
};

describe('step issues', () => {
  it('counts the issues listed in the report and those counted for a file', () => {
    const inline: BuildStepResult = {
      ...STEP,
      issuesFile: undefined,
      issueCounts: undefined,
      issues: [{ severity: 'error', code: 'x', message: 'm', context: null }],
    };
    expect([...severityCounts(inline)]).toEqual([['error', 1]]);
    expect([...severityCounts(STEP)]).toEqual([
      ['warning', 2],
      ['info', 1],
    ]);
    expect(issueTotal(STEP)).toBe(3);
    expect(issueTotal(inline)).toBe(1);
  });

  it("asks for the file with the build's time, so a cached file of another build is not used", () => {
    expect(stepIssuesUrl(STEP, REPORT)).toBe('build-report/xx-big.json?v=2026-01-01T00%3A00%3A00Z');
    expect(stepIssuesUrl({ ...STEP, issuesFile: undefined }, REPORT)).toBeNull();
  });

  it("keeps the file's issues in its order when it matches the report", () => {
    expect(checkedIssues(STEP, REPORT, FILE).map((i) => i.message)).toEqual(['a', 'b', 'c']);
  });

  it("refuses another step's file, another build's, or one whose issues differ from the counts", () => {
    expect(() => checkedIssues(STEP, REPORT, { ...FILE, id: 'xx-other' })).toThrow();
    expect(() =>
      checkedIssues(STEP, REPORT, { ...FILE, generatedAt: '2025-01-01T00:00:00Z' }),
    ).toThrow();
    expect(() => checkedIssues(STEP, REPORT, { ...FILE, issues: FILE.issues.slice(1) })).toThrow();
  });

  it('groups issues by severity, errors first, leaving empty groups out', () => {
    expect(issueGroups(FILE.issues).map((g) => [g.severity, g.issues.length])).toEqual([
      ['warning', 2],
      ['info', 1],
    ]);
  });
});
