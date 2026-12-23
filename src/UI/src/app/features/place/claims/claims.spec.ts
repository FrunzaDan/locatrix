import { CountryContentArtifact } from '../../../interfaces/content';
import { writtenView } from '../../../core/stores/country-content';
import { TEST_CONTENT } from '../../../testing/fake-data-source';
import { claimAnswer, ClaimAnswer } from './claim-answer';
import {
  claimsFile,
  CLAIMS_CATALOG,
  CLAIMS_VIEW,
  evenly,
  Numbers,
} from '../../../testing/test-claims';
import { Claim, claimsOf, Peers, rangeOf, rankOf, textFor } from './claims';

const content: CountryContentArtifact = { ...TEST_CONTENT, views: [CLAIMS_VIEW] };
const view = writtenView(content, 'claims', 'en');
const { datasets } = CLAIMS_CATALOG;
const REGION = { id: 'XX1', level: 'nuts3', parentId: 'XX' } as const;
const claims = claimsOf(view, REGION, datasets, []);
const claim = (id: string): Claim => claims.find((c) => c.id === id)!;

function ask(id: string, numbers: Numbers, peers: Peers | null = null): ClaimAnswer {
  return claimAnswer(claim(id), {
    place: { id: 'XX1' },
    file: claimsFile(numbers),
    datasets,
    country: 'Testland',
    among: 'the regions',
    peers,
    name: (x) => `Region ${x}`,
    countUnit: () => 'pupils',
  });
}
const peers = (values: Record<string, number>, total = Object.keys(values).length): Peers => ({
  values: new Map(Object.entries(values)),
  total,
});
const said = (a: ClaimAnswer) => a.sentences.join(' ');

describe('the list of claims', () => {
  it('takes the text of the place itself first, then its level’s, then the one for all', () => {
    const words: Record<string, string> = { 'a-XX1': 'here', 'a-nuts3': 'regions', a: 'all' };
    const texts = { text: (key: string) => words[key] ?? '' };
    expect(textFor(texts, 'a', REGION)).toBe('here');
    expect(textFor(texts, 'a', { id: 'XX2', level: 'nuts3' })).toBe('regions');
    expect(textFor(texts, 'a', { id: 'XX', level: 'country' })).toBe('all');
    expect(textFor(texts, 'b', REGION)).toBe('');
  });

  it('keeps the content’s order and puts the claims no figure answers last', () => {
    expect(claims.at(0)?.id).toBe('halved');
    expect(claims.at(-1)).toMatchObject({ id: 'poorest', category: null });
    expect(claim('older').companions.map((f) => f.id)).toEqual([
      'children',
      'older-census',
      'children-census',
    ]);
  });

  it('leaves out ranks and the country’s share for the country itself, and levels a dataset lacks', () => {
    const country = claimsOf(view, { id: 'XX', level: 'country' }, datasets, []).map((c) => c.id);
    expect(country).toContain('halved');
    expect(country).not.toContain('smallest');
    expect(country).not.toContain('school-below');
    expect(country).not.toContain('school-worst');
    const region = claimsOf(view, { id: 'XX2', level: 'nuts2', parentId: 'XX' }, datasets, []);
    expect(region.map((c) => c.id)).toEqual(['poorest']);
  });
});

describe('claims about the number of people', () => {
  it('states a population that did not halve (Biertan)', () => {
    const a = ask('halved', { 'xx-people/people': evenly(1992, 2887, 2026, 2962) });
    expect(a.lead).toBe('not');
    expect(said(a)).toBe(
      'In 1992, 2,887 people were registered here. In 2026, 2,962 people. Difference: +75 (+2.6 %).',
    );
    expect(a.rows.map((r) => [r.period, r.value])).toEqual([
      ['1992', '2,887'],
      ['2026', '2,962'],
    ]);
  });

  it('states a population that more than halved (Gogoșu), and exactly half counts', () => {
    const a = ask('halved', { 'xx-people/people': evenly(1992, 1435, 2026, 438) });
    expect(a.lead).toBe('so');
    expect(said(a)).toContain('Difference: −997 (−69.5 %).');
    expect(ask('halved', { 'xx-people/people': evenly(1992, 1000, 2026, 500) }).lead).toBe('so');
    expect(ask('halved', { 'xx-people/people': evenly(1992, 1000, 2026, 501) }).lead).toBe('not');
  });

  it('starts after a split and gives no lead (Malnaș)', () => {
    const numbers = {
      'xx-people/people': { ...evenly(1992, 4915, 2004, 4687), ...evenly(2005, 1139, 2026, 1017) },
    };
    const a = ask('halved', numbers);
    expect(a.lead).toBeNull();
    expect(said(a)).toContain('In 2005, 1,139 people were registered here. In 2026, 1,017 people.');
    expect(a.notes[0]).toContain('The years before 2005 are left out.');
  });

  it('gives no lead after a sudden rise (Bogdana) and says so', () => {
    const numbers = {
      'xx-people/people': { ...evenly(1992, 1885, 2024, 1510), 2025: 2503, 2026: 3480 },
    };
    const a = ask('growing', numbers);
    expect(a.lead).toBeNull();
    expect(a.notes[0]).toContain('rose from 1,510 to 2,503');
  });

  it('says when two years disagree about growth', () => {
    const people = { ...evenly(1992, 2887, 2016, 3097), ...evenly(2017, 3080, 2026, 2962) };
    const a = ask('growing', { 'xx-people/people': people });
    expect(a.lead).toBe('mixed');
    expect(said(a)).toBe(
      'In 2026, 2,962 people are registered here. Compared with 1992 (2,887 people): +75 (+2.6 %). Compared with 2016 (3,097 people): −135 (−4.4 %).',
    );
  });

  it('compares a place that began later with its own first year', () => {
    const a = ask('halved', { 'xx-people/people': evenly(2005, 1500, 2026, 1200) });
    expect(said(a)).toContain('In 2005, 1,500 people');
  });

  it('puts the census beside the register', () => {
    const a = ask('papers', {
      'xx-census/all': { 2021: 2239 },
      'xx-people/people': evenly(2020, 3069, 2026, 2962),
      'xx-people/other': {},
    });
    expect(a.lead).toBe('so');
    expect(said(a)).toMatch(
      /^Living here, 2021: 2,239\. Registered here, 2021: 3,051\. Difference: −812 \(−26\.6 %\)\. Registered here, 2026: 2,962\.$/,
    );
  });
});

describe('claims about ages, births and moves', () => {
  const ages = (old: number, oldest: number, children: number) => ({
    'xx-ages/old': { 2026: old },
    'xx-ages/oldest': { 2026: oldest },
    'xx-ages/children': { 2026: children },
  });

  it('adds the age groups up and shows both sources when they disagree (Biertan)', () => {
    const a = ask('older', {
      ...ages(400, 58, 430),
      'xx-census/old': { 2021: 373 },
      'xx-census/children': { 2021: 449 },
    });
    expect(a.lead).toBe('mixed');
    expect(said(a)).toBe(
      'Registered here, 2026: 458 people aged 65 and over, 430 people aged 0 to 14. Living here, 2021: 373 people aged 65 and over, 449 people aged 0 to 14.',
    );
    expect(a.rows).toHaveLength(4);
  });

  it('works with one source, saying what the other lacks, and gives no lead for counts below 20', () => {
    const one = ask('older', ages(100, 40, 90));
    expect(one).toMatchObject({ lead: 'so', notes: ['The census gives no ages.'] });
    expect(ask('older', ages(10, 5, 90))).toMatchObject({ lead: null });
  });

  it('compares births with ten years before, alone and three years together', () => {
    const births = { 2015: 40, 2016: 30, 2017: 36, 2023: 15, 2024: 21, 2025: 24 };
    const a = ask('births', { 'xx-births/births': births });
    expect(a.lead).toBe('so');
    expect(said(a)).toBe(
      'Births: 40 in 2015, 24 in 2025. Three years together: 106 in 2015–2017, 60 in 2023–2025.',
    );
    const few = ask('births', { 'xx-births/births': { ...births, 2015: 3, 2025: 4 } });
    expect(few.lead).toBeNull();
    expect(few.notes).toHaveLength(1);
  });

  it('does not compare births over a break in the series', () => {
    const a = ask('births', { 'xx-births/births': { 2015: 40, 2020: [30, 'b'], 2025: 24 } });
    expect(said(a)).toBe('Births, 2025: 24.');
    expect(a.notes[0]).toContain('changed its method');
  });

  it('states moves for one year and for ten, without a lead', () => {
    const a = ask('leaving', {
      'xx-moves/left': evenly(2016, 51, 2025, 51),
      'xx-moves/came': evenly(2016, 44, 2025, 44),
    });
    expect(a.lead).toBeNull();
    expect(said(a)).toBe(
      'Moved their registration here in 2025: 44. Moved it away: 51. Moved their registration here in 2016–2025: 440. Moved it away: 510.',
    );
  });
});

describe('claims about services, money and school', () => {
  it('shows a 0 beside the year before; a missing figure is not a 0', () => {
    const a = ask('doctor', { 'xx-doctors/family': { 2024: 1, 2025: 0 } });
    expect(a.lead).toBeNull();
    expect(said(a)).toBe('Family doctors: 1 in 2024, 0 in 2025.');
    const none = ask('doctor', { 'xx-people/people': { 2026: 5 } });
    expect(none).toMatchObject({ lead: 'none', rows: [] });
    expect(said(none)).toBe('The source lists no figure for this place.');
  });

  it('states the budget without a verdict', () => {
    const a = ask('budget', { 'xx-budget/spent': { 2015: 4989201, 2025: 18640507 } });
    expect(a.lead).toBeNull();
    expect(said(a)).toBe('Spending: 4,989,201 crowns in 2015, 18,640,507 crowns in 2025.');
  });

  const exam = (passed: number, present: number, flag?: string): Numbers => {
    const share = (passed / present) * 100;
    return {
      'xx-exam/passed': { 2024: passed, 2025: passed, 2026: passed },
      'xx-exam/present': { 2024: present, 2025: present, 2026: present },
      'xx-exam/share': { 2026: flag ? [share, flag] : share },
    };
  };

  it('sets the share beside the country’s, with its counts', () => {
    const a = ask('school-below', exam(60, 80));
    expect(a.lead).toBe('so');
    expect(said(a)).toBe('Passed, 2026: 75.0 % (60 of 80 pupils). Testland, 2026: 79.1 %.');
  });

  it('gives a small group no lead and no rank, but its three years together', () => {
    const below = ask('school-below', exam(3, 11, 's'));
    expect(below.lead).toBeNull();
    expect(below.notes[0]).toContain('fewer than 20 people');
    expect(below.notes[1]).toBe('2024–2026 together: 9 of 33 pupils (27.3 %).');
    const worst = ask('school-worst', exam(3, 11, 's'), peers({ A: 40, B: 90 }, 5));
    expect(worst.lead).toBeNull();
    expect(said(worst)).toBe(
      'Passed, 2026: 27.3 % (3 of 11 pupils). The values go from 40.0 to 90.0 %.',
    );
    expect(worst.notes.at(-1)).toContain(': 3.');
  });

  it('ranks from the lowest and never names the lowest place of a judgement', () => {
    const a = ask('school-worst', exam(60, 80), peers({ XX1: 75, A: 40, B: 90 }));
    expect(a.lead).toBe('not');
    expect(said(a)).toContain(
      'Place 2 of 3 among the regions, counted from the lowest value. The values go from 40.0 to 90.0 %.',
    );
    expect(said(a)).not.toContain('Region');
    expect(ask('school-worst', exam(60, 80), peers({ XX1: 75, A: 75, B: 90 }))).toMatchObject({
      lead: 'so',
      sentences: expect.arrayContaining(['Others with the same value: 1.']),
    });
  });

  it('says when the place’s latest exam is older than the others’', () => {
    const a = ask('school-below', { 'xx-exam/share': { 2022: 50 } });
    expect(a.notes).toEqual(['The latest year with a figure for this place is 2022.']);
  });

  it('names the place with the fewest people, a neutral fact', () => {
    const numbers = { 'xx-people/people': { 2026: 2962 } };
    const a = ask('smallest', numbers, peers({ XX1: 2962, A: 568, B: 9000 }));
    expect(a.lead).toBe('not');
    expect(said(a)).toContain('The lowest value: Region A, 568 people.');
    expect(ask('smallest', numbers, peers({ XX1: 2962 })).notes[0]).toContain('no other place');
    expect(ask('smallest', numbers).sentences).toEqual(['Registered here, 2026: 2,962 people.']);
  });

  it('ranks spending without a lead', () => {
    const a = ask('spends-least', { 'xx-budget/spent': { 2025: 10 } }, peers({ XX1: 10, A: 20 }));
    expect(a.lead).toBeNull();
    expect(said(a)).toContain('Place 1 of 2');
  });

  it('shows the nearest figures of a claim nobody can check', () => {
    const a = ask('poorest', { 'xx-budget/spent': { 2025: 10 } });
    expect(a.lead).toBe('none');
    expect(said(a)).toBe('Spending, 2025: 10 crowns.');
    expect(ask('poorest', {}).rows).toEqual([]);
    expect(a.notes).toEqual([]);
    expect(ask('poorest', { 'xx-budget/spent': { 2025: -10 } }).notes).toEqual([
      'Money came back.',
    ]);
  });
});

describe('ranks', () => {
  const three = peers({ a: 1, b: 2, c: 2 });
  it('counts from either end and shares a tie', () => {
    expect(rankOf(three, 'b', 'low')).toEqual({ place: 2, of: 3, tied: 1 });
    expect(rankOf(three, 'b', 'high')).toEqual({ place: 1, of: 3, tied: 1 });
    expect(rankOf(three, 'x', 'low')).toBeNull();
  });
  it('gives the range and every place at the low end', () => {
    expect(rangeOf(three)).toEqual({ low: 1, high: 2, lowest: ['a'] });
    expect(rangeOf(peers({ a: 1 }))).toBeNull();
  });
});
