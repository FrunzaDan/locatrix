import { writtenView } from '../../../core/stores/country-content';
import { peerStanding } from '../../../shared/analytics/peers';
import { TEST_CONTENT } from '../../../testing/fake-data-source';
import { PEERS_VIEW, peersCatalog, TEST_PEERS } from '../../../testing/test-peers';
import {
  checkTexts,
  measureRow,
  outsideTexts,
  peerFigures,
  peerStrip,
  positionText,
  STRIP_REACH,
} from './similar';

const VIEW = writtenView({ ...TEST_CONTENT, views: [PEERS_VIEW] }, PEERS_VIEW.id, 'en');
const DATASETS = peersCatalog().datasets;
const figures = (series = TEST_PEERS.measures) => peerFigures(series, VIEW, DATASETS);
const twenty = Array.from({ length: 20 }, (_, i) => i + 1);

/** The words for an own value against twenty others. */
function words(own: number | null, others: readonly (number | null)[]): string {
  const values = [own, ...others];
  return positionText(
    peerStanding(
      { values },
      0,
      others.map((_, i) => i + 1),
    ),
  );
}

describe('peerFigures', () => {
  it('takes the words from the view and says when a value is a mean of years', () => {
    const [money, homes] = figures();
    expect(money).toMatchObject({
      label: 'Own money',
      about: 'What own money counts.',
      log: false,
    });
    expect(money.period).toBe('2024');
    expect(homes.period).toBe('mean of 2022–2024');
    expect(figures(TEST_PEERS.traits).map((t) => t.log)).toEqual([true, false, false]);
  });

  it('leaves out a figure the catalog does not have, and names one without words by its indicator', () => {
    expect(peerFigures(TEST_PEERS.measures, VIEW, DATASETS.slice(0, 4))).toHaveLength(1);
    expect(peerFigures(TEST_PEERS.measures, undefined, DATASETS)[0].label).toBe('money');
  });
});

describe('positionText', () => {
  it('counts the places below, among those with a value', () => {
    expect(words(14.5, twenty)).toBe('Higher than 14 of 20');
    expect(words(14.5, [...twenty.slice(0, 15), null, null])).toBe('Higher than 14 of 15');
  });

  it('says ties and the ends', () => {
    expect(words(21, twenty)).toBe('Higher than all 20');
    expect(words(0, twenty)).toBe('Lower than all 20');
    expect(words(3, twenty)).toBe('Higher than 2 of 20, the same as 1');
    expect(words(1, twenty)).toBe('The same as 1 of 20, lower than the others');
    expect(
      words(
        0,
        twenty.map(() => 0),
      ),
    ).toBe('The same as all 20');
  });

  it('compares nothing with fewer than ten values, or without one of its own', () => {
    const nine = twenty.map((v) => (v <= 9 ? v : null));
    expect(words(5, nine)).toBe('Too few to compare: 9 of 20 have a value.');
    expect(words(null, twenty)).toBe('This place has no value to compare.');
  });

  it('never judges', () => {
    for (const own of [0, 1, 3, 10.5, 21]) {
      expect(words(own, twenty)).not.toMatch(/better|worse|best|worst/i);
    }
  });
});

describe('measureRow', () => {
  const peers = twenty;

  it('has the value, the middle half and the strip', () => {
    const row = measureRow(figures()[0], 0, peers);
    expect(row.value).toBe('0 EUR');
    expect(row.half).toBe('The middle half of them: 575 – 1,525 EUR. The middle one: 1,050 EUR.');
    expect(row.without).toBeNull();
    expect(row.strip?.dots).toHaveLength(20);
  });

  it('draws nothing where too few have a value', () => {
    const row = measureRow(figures()[2], 0, peers);
    expect(row.position).toContain('Too few to compare: 5 of 20');
    expect(row).toMatchObject({ strip: null, half: null, without: null });
  });
});

describe('peerStrip', () => {
  const strip = (own: number | null, values: readonly number[]) =>
    peerStrip(
      peerStanding(
        { values: [own, ...values] },
        0,
        values.map((_, i) => i + 1),
      ),
      String,
    )!;

  it('keeps every place inside its ends, the page’s own included', () => {
    const s = strip(200, twenty);
    expect(s.own).toBe(97);
    expect(Math.min(...s.dots.map((d) => d.x))).toBe(3);
    expect(s).toMatchObject({ min: '1', max: '200' });
  });

  it('puts equal values in a stack that stays within its height', () => {
    const s = strip(
      1,
      twenty.map(() => 0),
    );
    expect(new Set(s.dots.map((d) => d.y)).size).toBe(20);
    expect(Math.max(...s.dots.map((d) => Math.abs(d.y)))).toBeLessThanOrEqual(STRIP_REACH);
  });

  it('stands in the middle when every value is the same', () => {
    const s = strip(4, [4, 4]);
    expect([s.own, s.median, s.dots[0].x]).toEqual([50, 50, 50]);
  });
});

describe('the sentences about a place', () => {
  it('name the traits on which it is outside all the places like it', () => {
    const traits = figures(TEST_PEERS.traits);
    expect(outsideTexts(traits, 5, [4, 6])).toEqual([]);
    expect(outsideTexts(traits, 0, [1, 2])).toEqual([
      'On “Residents”, “Older people” and “Distance from a city”, this place is lower than all of them.',
    ]);
    expect(outsideTexts(traits.slice(0, 1), 9, [1, 2])).toEqual([
      'On “Residents”, this place is higher than all of them.',
    ]);
  });

  it('say a check’s words only from its number up', () => {
    const checks = figures(TEST_PEERS.checks);
    expect(checkTexts(checks, 3)).toEqual([
      'Registered here, living elsewhere: 31 % (2024). What registered here, living elsewhere counts.',
    ]);
    expect(checkTexts(checks, 4)).toEqual([]);
  });
});
