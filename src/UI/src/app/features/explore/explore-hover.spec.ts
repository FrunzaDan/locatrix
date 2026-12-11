import type { PlaceArtifact } from '../../interfaces/generated/artifacts';
import { placeTrend } from './explore-hover';

function file(values: readonly (number | null)[]): PlaceArtifact {
  return {
    datasets: [
      {
        id: 'xx-pop',
        version: 'v1',
        periods: values.map((_, i) => String(2010 + i)),
        indicators: [{ id: 'population', values }],
      },
    ],
  } as unknown as PlaceArtifact;
}

describe('placeTrend', () => {
  it('takes the last periods with a value, skipping gaps', () => {
    const trend = placeTrend(file([1, 2, null, 4, 5]), 'xx-pop', 'population', 3)!;
    expect(trend.values).toEqual([2, 4, 5]);
    expect(trend.label).toBe('2011–2014');
  });

  it('gives nothing without the indicator, the file or two values', () => {
    expect(placeTrend(file([1, 2]), 'xx-pop', 'other')).toBeNull();
    expect(placeTrend(null, 'xx-pop', 'population')).toBeNull();
    expect(placeTrend(file([null, 3]), 'xx-pop', 'population')).toBeNull();
  });
});
