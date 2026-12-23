import { sourcesOfYears } from './source-years';

const OLD = { attribution: 'Local budgets 1999–2014: the ministry' };
const SITE = { attribution: 'Local budgets 2015–2023 and 2025: the ministry (Law 179/2022)' };
const NEW = { attribution: 'Local budgets: the ministry (CC BY 4.0)' };

describe('sourcesOfYears', () => {
  it('leaves out a source whose own years hold none of the years used', () => {
    expect(sourcesOfYears([OLD, SITE, NEW], [2023, 2024, 2025])).toEqual([SITE, NEW]);
    expect(sourcesOfYears([OLD, SITE, NEW], [2010])).toEqual([OLD, NEW]);
    expect(sourcesOfYears([OLD, SITE, NEW], [2014, 2015])).toEqual([OLD, SITE, NEW]);
  });

  it('keeps every source without years, and never leaves none', () => {
    expect(sourcesOfYears([OLD, NEW], [])).toEqual([OLD, NEW]);
    expect(sourcesOfYears([OLD], [2024])).toEqual([OLD]);
  });
});
