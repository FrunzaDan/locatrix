import { flagMeaning } from './flag-meaning';

describe('flagMeaning', () => {
  it('says how the site treats the value, by what the catalog marks the code as', () => {
    expect(flagMeaning({})).toContain('shown as published');
    expect(flagMeaning({ seriesBreak: true })).toContain('not fully comparable');
    expect(flagMeaning({ smallGroup: true })).toContain('no rank');
    expect(flagMeaning({ coverageGap: true })).toContain('Not a measured value');
  });

  it('says first what is no measurement at all', () => {
    expect(flagMeaning({ seriesBreak: true, coverageGap: true })).toContain('Not a measured value');
  });
});
