import {
  defaultPeriod,
  includesModelled,
  isModelled,
  kindFilterLabel,
  kindLabel,
  matchesKind,
  modelledDefaultPeriod,
  modelledNote,
  parseKindFilter,
  periodYears,
  withKindLabel,
} from './indicator-kind';

const observed = { kind: undefined, scenario: undefined };
const rcp45 = { kind: 'modelled' as const, scenario: 'RCP4.5' };

describe('indicator kind (ADR-0041)', () => {
  it('reads an absent kind and "observed" as observed', () => {
    expect(isModelled(observed)).toBe(false);
    expect(isModelled({ kind: 'observed' })).toBe(false);
    expect(isModelled(null)).toBe(false);
    expect(isModelled(rcp45)).toBe(true);
  });

  it('labels a modelled indicator with its scenario, an observed one not at all', () => {
    expect(kindLabel(rcp45)).toBe('Modelled (RCP4.5)');
    expect(kindLabel({ kind: 'modelled' })).toBe('Modelled');
    expect(kindLabel(observed)).toBeNull();
    expect(withKindLabel('Hottest day, 2021–2050', rcp45)).toBe(
      'Hottest day, 2021–2050, Modelled (RCP4.5)',
    );
    expect(withKindLabel('Population, 2024', observed)).toBe('Population, 2024');
    expect(withKindLabel('', rcp45)).toBe('Modelled (RCP4.5)');
  });

  it('reads the years of a period', () => {
    expect(periodYears('2030')).toEqual({ from: 2030, to: 2030 });
    expect(periodYears('2021-2050')).toEqual({ from: 2021, to: 2050 });
    expect(periodYears('2026-Q2')).toEqual({ from: 2026, to: 2026 });
    expect(periodYears('2026-03')).toEqual({ from: 2026, to: 2026 });
    expect(periodYears('latest')).toBeNull();
  });

  describe('default period', () => {
    const periods = ['1971-2000', '2021-2050', '2071-2100'];

    it('is the period containing the year for a modelled indicator, never the last', () => {
      expect(modelledDefaultPeriod(periods, 2026)).toBe('2021-2050');
      expect(defaultPeriod(periods, rcp45, '2071-2100', 2026)).toBe('2021-2050');
    });

    it('is the nearest later period when none contains the year', () => {
      expect(modelledDefaultPeriod(['2071-2100', '1971-2000', '2041-2070'], 2026)).toBe(
        '2041-2070',
      );
      expect(modelledDefaultPeriod(['2024', '2027', '2030'], 2026)).toBe('2027');
    });

    it('is the latest when every period lies before the year, and none for no period', () => {
      expect(modelledDefaultPeriod(['1971-2000', '2001-2020'], 2026)).toBe('2001-2020');
      expect(modelledDefaultPeriod([], 2026)).toBeUndefined();
    });

    it('stays the page’s latest period for an observed indicator', () => {
      expect(defaultPeriod(['2024', '2023', '2022'], observed, '2024', 2026)).toBe('2024');
      expect(defaultPeriod(periods, observed, '2071-2100', 2026)).toBe('2071-2100');
      expect(defaultPeriod([], observed, undefined, 2026)).toBeUndefined();
    });
  });

  it('finds modelled data among indicators', () => {
    expect(includesModelled([observed, rcp45])).toBe(true);
    expect(includesModelled([observed])).toBe(false);
  });

  it('filters datasets by kind; no filter keeps every dataset', () => {
    const climate = { indicators: [rcp45] };
    const mixed = { indicators: [rcp45, observed] };
    const people = { indicators: [observed] };
    expect([climate, mixed, people].filter((d) => matchesKind(d, 'modelled'))).toEqual([
      climate,
      mixed,
    ]);
    expect([climate, mixed, people].filter((d) => matchesKind(d, 'observed'))).toEqual([
      mixed,
      people,
    ]);
    expect([climate, mixed, people].filter((d) => matchesKind(d, null)).length).toBe(3);
    expect(parseKindFilter('modelled')).toBe('modelled');
    expect(parseKindFilter('observed')).toBe('observed');
    expect(parseKindFilter('projected')).toBeNull();
    expect(parseKindFilter(null)).toBeNull();
    expect(kindFilterLabel('modelled')).toBe('Modelled');
    expect(kindFilterLabel('observed')).toBe('Observed');
  });

  it('writes a download note for a modelled indicator only', () => {
    expect(modelledNote({ ...rcp45, name: 'Hottest day' })).toBe(
      'Hottest day: Modelled (RCP4.5), values from a model, not measurements',
    );
    expect(modelledNote({ ...observed, name: 'Population' })).toBeNull();
  });
});
