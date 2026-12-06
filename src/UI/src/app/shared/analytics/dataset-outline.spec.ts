import { PER_YEAR_MANIFEST } from '../../testing/per-year-data';
import {
  DatasetOutline,
  manifestOutline,
  sameYearsRequest,
  placeYears,
  yearsRequest,
} from './dataset-outline';

describe('dataset outline', () => {
  const perYear = manifestOutline(PER_YEAR_MANIFEST);
  const oneFile: DatasetOutline = { datasetId: 'xx-population', perYear: false, periods: () => [] };

  it('asks for the shown years of a dataset published per year, and for all of a one-file dataset', () => {
    expect(yearsRequest(perYear, 'xx-population', ['2024-Q1', '2024', undefined])).toEqual({
      datasetId: 'xx-population',
      years: ['2024'],
    });
    expect(yearsRequest(oneFile, 'xx-population', ['2024'])).toEqual({
      datasetId: 'xx-population',
      years: null,
    });
    // Nothing until the outline of that dataset is loaded.
    expect(yearsRequest(undefined, 'xx-population', ['2024'])).toBeUndefined();
    expect(yearsRequest(perYear, 'xx-other', ['2024'])).toBeUndefined();
  });

  it('treats requests for the same years as equal, and all years as different from none', () => {
    expect(
      sameYearsRequest({ datasetId: 'a', years: ['2024'] }, { datasetId: 'a', years: ['2024'] }),
    ).toBe(true);
    expect(sameYearsRequest({ datasetId: 'a', years: null }, { datasetId: 'a', years: [] })).toBe(
      false,
    );
    expect(
      sameYearsRequest({ datasetId: 'a', years: ['2024'] }, { datasetId: 'b', years: ['2024'] }),
    ).toBe(false);
    expect(sameYearsRequest(undefined, undefined)).toBe(true);
  });

  it('finds the years of a place’s latest rows from the manifest alone', () => {
    // North's latest population is in 2023 (listed in `earlier`); South's in the last year, 2024.
    expect(placeYears(PER_YEAR_MANIFEST, 'nuts3', 'XX1')).toEqual(['2023']);
    expect(placeYears(PER_YEAR_MANIFEST, 'nuts3', 'XX2')).toEqual(['2024']);
    // A level the dataset has no values at needs nothing.
    expect(placeYears(PER_YEAR_MANIFEST, 'lau', 'XX1')).toEqual([]);
  });
});
