import { TEST_CHECKS } from '../../testing/test-checks';
import {
  countryFindings,
  listedPlaces,
  localiseChecks,
  placesByName,
  placesListed,
  sideIndicators,
  testLabel,
} from './two-source-checks';

describe('two-source checks', () => {
  it('translates titles and descriptions from the texts table and drops it', () => {
    const ro = localiseChecks(TEST_CHECKS, 'ro');
    expect(ro.texts).toBeUndefined();
    expect(ro.findings[0].title).toBe('Școli: registrul și harta');
    // No translation: the English text stays.
    expect(ro.findings[0].description).toBe('The two sources differ here: scope and date.');
    expect(localiseChecks(TEST_CHECKS, 'en').findings[0].title).toBe(
      'Schools: the register and the map',
    );
  });

  it("keeps one country's findings in the file's order", () => {
    expect(countryFindings(TEST_CHECKS, 'XX').map((f) => f.id)).toEqual(['xx-schools']);
    expect(countryFindings(TEST_CHECKS, 'ZZ')).toEqual([]);
    expect(countryFindings(undefined, 'XX')).toEqual([]);
  });

  it('lists the indicators a side sums and the distinct places a finding lists', () => {
    const [finding] = TEST_CHECKS.findings;
    expect(sideIndicators(finding.a)).toEqual(['population']);
    expect(sideIndicators(finding.b)).toEqual(['schools', 'kindergartens']);
    // XX2 is in b-above-a and in b-only: counted once.
    expect(listedPlaces(finding)).toBe(1);
  });

  it('orders places by name, never by value', () => {
    const names: Record<string, string> = { a: 'Șelimbăr', b: 'Arad', c: 'Zalău', d: 'Arad' };
    const places = [
      { geoId: 'c', a: 1, b: 9 },
      { geoId: 'a', a: 5, b: 0 },
      { geoId: 'd', a: 2, b: 2 },
      { geoId: 'b', a: 3, b: 4 },
    ];
    expect(placesByName(places, (id) => names[id], 'ro').map((p) => p.geoId)).toEqual([
      'b',
      'd',
      'a',
      'c',
    ]);
  });

  it('words tests and counts without calling a side wrong', () => {
    expect(testLabel('b-above-a')).toBe('Places where source B counts more than source A');
    expect(testLabel('a-only')).toBe('Places where source A counts some and source B none');
    expect(testLabel('b-only')).toBe('Places where source B counts some and source A none');
    expect(placesListed(1)).toBe('1 place listed');
    expect(placesListed(1623)).toBe('1,623 places listed');
  });
});
