import { OverlayProperty } from '../../interfaces/catalog';
import { bandOf, bandRangeText, shownBand } from './value-bands';

describe('value bands', () => {
  const pm10: OverlayProperty = {
    id: 'pm10Mean',
    name: 'PM10 annual mean',
    kind: 'number',
    unit: 'µg/m³',
    decimals: 1,
    bands: [
      { upTo: 20, rating: 'good', label: 'Meets the 2030 EU limit' },
      { upTo: 40, rating: 'fair', label: "Meets today's EU limit, not the 2030 one" },
      { rating: 'poor', label: "Above today's EU limit" },
    ],
  };

  it('puts a value equal to a limit in the band that meets it', () => {
    expect([0, 20, 20.01, 40, 40.5].map((v) => bandOf(pm10.bands!, v).rating)).toEqual([
      'good',
      'good',
      'fair',
      'fair',
      'poor',
    ]);
  });

  it('rates a value as it is written: 20.01 is shown as 20.0 and meets a limit of 20', () => {
    expect([20.01, 20.049, 20.05, 40.2].map((v) => shownBand(pm10, v)?.rating)).toEqual([
      'good',
      'good',
      'fair',
      'poor',
    ]);
    expect(shownBand({ ...pm10, bands: undefined }, 20)).toBeNull();
  });

  it('describes each range without trailing decimals on whole limits', () => {
    expect([0, 1, 2].map((i) => bandRangeText(pm10, i))).toEqual([
      'Up to 20 µg/m³',
      'Over 20, up to 40 µg/m³',
      'Over 40 µg/m³',
    ]);
  });
});
