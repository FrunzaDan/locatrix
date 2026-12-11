import { describe, expect, it } from 'vitest';
import { ValueFlag } from '../../../shared/analytics/flags';
import { sharedFlags } from './shared-flags';

const flag = (code: string, label = code): ValueFlag => ({ code, label, described: true });

describe('sharedFlags', () => {
  it('returns the flags every item carries, in any order', () => {
    const a = flag('p', 'provisional');
    const e = flag('e', 'estimated');
    expect(sharedFlags([{ flags: [a, e] }, { flags: [flag('e', 'estimated'), a] }])).toEqual([
      a,
      e,
    ]);
  });
  it('returns none for a single item, no flags, or a difference', () => {
    const p = flag('p');
    expect(sharedFlags([{ flags: [p] }])).toEqual([]);
    expect(sharedFlags([{}, {}])).toEqual([]);
    expect(sharedFlags([{ flags: [p] }, {}])).toEqual([]);
    expect(sharedFlags([{ flags: [p] }, { flags: [flag('p', 'other')] }])).toEqual([]);
    expect(sharedFlags([{ flags: [p] }, { flags: [p, flag('e')] }])).toEqual([]);
  });
});
