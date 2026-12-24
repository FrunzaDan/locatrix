import { ChecksArtifact } from '../../interfaces/checks';
import { TEST_CHECKS } from '../../testing/test-checks';
import {
  LAU_ID,
  sectionDatasets,
  sectionsCatalog,
  sectionsPlaceFile,
} from '../../testing/place-sections-fixture';
import {
  ancestorsToLoad,
  placeChecks,
  placeSections,
  sectionDatasets as datasetsOf,
  sectionRows,
} from './place-sections';

const categories = () => sectionsCatalog().categories ?? [];
const NORTH = { id: 'XX1', name: 'North', level: 'nuts3' as const };

describe('placeSections', () => {
  it('groups by top-level category in catalog order, child categories under their parent', () => {
    const sections = placeSections({
      file: sectionsPlaceFile('XX1')!,
      level: 'nuts3',
      datasets: sectionDatasets(),
      categories: categories(),
    });
    expect(sections.map((s) => s.id)).toEqual(['economy', 'demographics', 'health']);
    const economy = sections[0];
    expect(economy.datasets.map((d) => d.dataset.id)).toEqual(['xx-income']);
    expect(economy.children.map((c) => [c.id, c.datasets.map((d) => d.dataset.id)])).toEqual([
      ['public-money', ['xx-grants']],
    ]);
    const demographics = sections[1];
    expect(demographics.datasets.map((d) => d.dataset.id)).toEqual(['xx-population']);
    expect(demographics.children.map((c) => c.id)).toEqual(['society']);
    // A category without values (civic) has no section; health has no child.
    expect(sections[2].children).toEqual([]);
  });

  it('draws a total’s parts as one full bar, every part the catalog lists, and keeps the total’s row', () => {
    const sections = placeSections({
      file: sectionsPlaceFile('XX1')!,
      level: 'nuts3',
      datasets: sectionDatasets(),
      categories: categories(),
    });
    const census = sections[1].children[0].datasets[0];
    expect(census.rows.map((r) => r.indicator.id)).toEqual(['total']);
    expect(census.compositions).toHaveLength(1);
    const bar = census.compositions[0];
    expect(bar.totalId).toBe('total');
    expect(bar.total?.name).toBe('Population, census');
    expect(bar.totalValue).toBe(100);
    expect(bar.period).toBe('2021');
    expect(bar.parts.map((p) => [p.indicator.name, p.value])).toEqual([
      ['Group A', 60],
      ['Group B', 30],
      ['Not declared', 10],
    ]);
    // Table rows: parts are in their bar, not in the rows.
    expect(sectionRows(sections).map((r) => r.indicator.id)).not.toContain('group_0');
  });

  it('gives a part without a value in the bar’s period a null value, not a zero', () => {
    const file = sectionsPlaceFile('XX1')!;
    const sections = placeSections({
      file: {
        datasets: file.datasets.map((d) =>
          d.id === 'xx-identity'
            ? { ...d, indicators: d.indicators.filter((i) => i.id !== 'group_1') }
            : d,
        ),
      },
      level: 'nuts3',
      datasets: sectionDatasets(),
      categories: categories(),
    });
    const bar = sections[1].children[0].datasets[0].compositions[0];
    expect(bar.parts.map((p) => p.value)).toEqual([60, null, 10]);
  });

  it('says each sensitivity note and money caveat once per section', () => {
    const sections = placeSections({
      file: sectionsPlaceFile('XX1')!,
      level: 'nuts3',
      datasets: sectionDatasets(),
      categories: categories(),
    });
    expect(sections[0].notes).toEqual([
      'Paid in the period',
      "A programme's money is not a measure of need or of wrongdoing.",
    ]);
    expect(sections[1].notes).toEqual([
      'Self-declared at the census; shown as INS publishes it, not ranked.',
    ]);
    expect(sections[2].notes).toEqual([]);
  });

  it('on a lower level, takes datasets its level lacks from the nearest ancestor, marked as the ancestor’s', () => {
    const sections = placeSections({
      file: sectionsPlaceFile(LAU_ID)!,
      level: 'lau',
      ancestors: [{ place: NORTH, file: sectionsPlaceFile('XX1')! }],
      datasets: sectionDatasets(),
      categories: categories(),
    });
    const all = datasetsOf(sections);
    expect(all.map((d) => [d.dataset.id, d.from?.id ?? null])).toEqual([
      ['xx-income', 'XX1'],
      ['xx-grants', 'XX1'],
      ['xx-population', 'XX1'],
      ['xx-identity', null],
      ['xx-doctors', 'XX1'],
      ['xx-mayor', null],
    ]);
    // In each section the place's own values come first.
    const demographics = sections.find((s) => s.id === 'demographics')!;
    expect(demographics.datasets.map((d) => d.dataset.id)).toEqual(['xx-population']);
    expect(demographics.children[0].datasets.map((d) => d.from)).toEqual([null]);
    // The census table is published for municipalities: never taken from the county.
    expect(all.filter((d) => d.dataset.id === 'xx-identity')).toHaveLength(1);
    expect(sections.map((s) => s.id)).toEqual(['economy', 'demographics', 'health', 'civic']);
  });

  it('never takes from an ancestor a dataset published at the page’s level (a data gap stays a gap)', () => {
    const sections = placeSections({
      file: { datasets: [] },
      level: 'lau',
      ancestors: [{ place: NORTH, file: sectionsPlaceFile('XX1')! }],
      datasets: sectionDatasets(),
      categories: categories(),
    });
    expect(datasetsOf(sections).map((d) => d.dataset.id)).not.toContain('xx-identity');
  });

  it('puts a category the catalog does not list (or whose parent it does not list) on its own, after the rest', () => {
    const sections = placeSections({
      file: sectionsPlaceFile('XX1')!,
      level: 'nuts3',
      datasets: sectionDatasets().map((d) =>
        d.id === 'xx-grants' ? { ...d, category: 'unknown' } : d,
      ),
      categories: categories().map((c) =>
        c.id === 'society' ? { ...c, parent: 'not-listed' } : c,
      ),
    });
    expect(sections.map((s) => s.id)).toEqual([
      'economy',
      'demographics',
      'society',
      'health',
      'unknown',
    ]);
  });
});

describe('ancestorsToLoad', () => {
  it('keeps the ancestors at a level where a dataset the page’s level lacks is published', () => {
    const chain = [{ id: 'XX1', level: 'nuts3' as const }];
    expect(ancestorsToLoad('lau', chain, sectionDatasets())).toEqual(chain);
    // Every dataset is published for municipalities: no ancestor is needed.
    const all = sectionDatasets().map((d) => ({ geoLevels: [...d.geoLevels, 'lau' as const] }));
    expect(ancestorsToLoad('lau', chain, all)).toEqual([]);
    expect(ancestorsToLoad('nuts3', [], sectionDatasets())).toEqual([]);
  });
});

describe('placeChecks', () => {
  it('lists the checks of the country and level that list the place, with both values and the tests', () => {
    const found = placeChecks(TEST_CHECKS, 'XX', { id: 'XX2', level: 'nuts3' });
    expect(found).toHaveLength(1);
    expect(found[0].finding.id).toBe('xx-schools');
    expect([found[0].a, found[0].b]).toEqual([0, 4]);
    expect(found[0].tests).toEqual(['b-above-a', 'b-only']);
  });

  it('lists nothing for a place no test lists, another level or another country', () => {
    expect(placeChecks(TEST_CHECKS, 'XX', { id: 'XX1', level: 'nuts3' })).toEqual([]);
    expect(placeChecks(TEST_CHECKS, 'XX', { id: 'XX2', level: 'lau' })).toEqual([]);
    expect(placeChecks(TEST_CHECKS, 'YY', { id: 'XX2', level: 'nuts3' })).toEqual([]);
    expect(placeChecks(undefined, 'XX', { id: 'XX2', level: 'nuts3' })).toEqual([]);
  });

  it('gives a side with no value here null', () => {
    const artifact: ChecksArtifact = {
      ...TEST_CHECKS,
      findings: [
        {
          ...TEST_CHECKS.findings[0],
          tests: [{ test: 'b-only', count: 1, places: [{ geoId: 'XX1', b: 3 }] }],
        },
      ],
    };
    const found = placeChecks(artifact, 'XX', { id: 'XX1', level: 'nuts3' });
    expect([found[0].a, found[0].b]).toEqual([null, 3]);
  });
});
