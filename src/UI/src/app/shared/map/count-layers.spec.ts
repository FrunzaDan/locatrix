import { CountryContentArtifact } from '../../interfaces/content';
import { writtenView } from '../../core/stores/country-content';
import { TEST_CONTENT, testOverlay } from '../../testing/fake-data-source';
import {
  COUNT_LAYERS_VIEW,
  countLayers,
  countMapLink,
  countOfFeature,
  recordMapLink,
} from './count-layers';

const CONTENT: CountryContentArtifact = {
  ...TEST_CONTENT,
  views: [
    {
      id: COUNT_LAYERS_VIEW,
      figures: [
        { id: 'shops', refs: [{ datasetId: 'd', indicatorId: 'shops' }], layers: ['shops'] },
        {
          id: 'fuel',
          refs: [{ datasetId: 'd', indicatorId: 'fuel' }],
          group: 'fuel',
          layers: ['energy'],
        },
        { id: 'quakes', refs: [{ datasetId: 'q', indicatorId: 'quakes' }], layers: ['quakes'] },
        {
          id: 'schools',
          refs: [
            { datasetId: 's', indicatorId: 'units' },
            { datasetId: 's', indicatorId: 'private' },
          ],
          layers: ['high', 'low'],
          texts: { partial: { en: 'Some have no position.' } },
        },
      ],
    },
  ],
};
const VIEW = writtenView(CONTENT, COUNT_LAYERS_VIEW, 'en');
const plain = { colorBy: undefined, categories: undefined };
const energy = testOverlay({
  id: 'energy',
  style: {
    colorBy: 'kind',
    categories: [
      { value: 'fuel', label: 'Fuel' },
      { value: 'charging', label: 'Charging' },
    ],
  },
});
const quakes = testOverlay({
  id: 'quakes',
  period: '2024–2026',
  time: { property: 'date', resolution: 'year' },
  style: plain,
});
const layer = (id: string) => testOverlay({ id, style: plain });
const OVERLAYS = [layer('shops'), energy, quakes, layer('high'), layer('low')];

const of = (datasetId: string, indicatorId: string) =>
  countLayers(VIEW, { datasetId, indicatorId }, OVERLAYS)!;
const point = (properties: Record<string, string>) => ({
  properties: { id: '1', name: 'One', ...properties },
});
const periods = () => ['2024', '2025'];

describe('counts and the map layers of what they count (ADR-0120)', () => {
  it('pairs only the counts the country names, and only when the catalog has every layer', () => {
    expect(of('d', 'shops').layers.map((l) => l.id)).toEqual(['shops']);
    expect(of('d', 'other')).toBeNull();
    expect(countLayers(VIEW, { datasetId: 's', indicatorId: 'units' }, [layer('high')])).toBeNull();
    expect(countLayers(undefined, { datasetId: 'd', indicatorId: 'shops' }, OVERLAYS)).toBeNull();
  });

  it('opens the layer on the place, or on the whole country', () => {
    expect(countMapLink(of('d', 'shops'), '2025', 'XX1')).toEqual({
      commands: ['/gods-eye'],
      queryParams: { overlays: 'shops', place: 'XX1' },
    });
    expect(countMapLink(of('d', 'shops'), '2025', null)?.queryParams).toEqual({
      overlays: 'shops',
    });
  });

  it('hides the kinds that are not counted', () => {
    expect(countMapLink(of('d', 'fuel'), '2025', 'XX1')?.queryParams).toEqual({
      overlays: 'energy',
      ohide: 'energy:charging',
      place: 'XX1',
    });
  });

  it('shows a layer by year in the count’s own year, and gives no link for a year it lacks', () => {
    expect(countMapLink(of('q', 'quakes'), '2025', null)?.queryParams).toEqual({
      overlays: 'quakes',
      otime: 'quakes:2025',
    });
    expect(countMapLink(of('q', 'quakes'), '1999', null)).toBeNull();
    expect(recordMapLink(of('q', 'quakes'), '1999', '7', null)).toBeNull();
  });

  it('selects one record, except where not every record is on one layer', () => {
    expect(recordMapLink(of('d', 'fuel'), '2025', '7', 'XX1')?.queryParams).toEqual({
      overlays: 'energy',
      ohide: 'energy:charging',
      feature: 'energy/7',
      place: 'XX1',
    });
    expect(of('s', 'private').partial).toBe('Some have no position.');
    expect(countMapLink(of('s', 'private'), '2025', 'XX1')?.queryParams).toEqual({
      overlays: 'high,low',
      place: 'XX1',
    });
    expect(recordMapLink(of('s', 'private'), '2025', '7', 'XX1')).toBeNull();
  });

  it('leads a point back to the count of its kind, in its place', () => {
    const fuel = point({ uat: 'XX11', kind: 'fuel' });
    expect(countOfFeature(VIEW, energy, fuel, periods)).toEqual({
      ref: { datasetId: 'd', indicatorId: 'fuel' },
      place: 'XX11',
    });
    expect(
      countOfFeature(VIEW, energy, point({ uat: 'XX11', kind: 'charging' }), periods),
    ).toBeNull();
    // Outside every place of the country.
    expect(countOfFeature(VIEW, energy, point({ kind: 'fuel' }), periods)).toBeNull();
    expect(countOfFeature(undefined, energy, fuel, periods)).toBeNull();
  });

  it('leads a point back to no count of a year that is not counted', () => {
    const at = (date: string) =>
      countOfFeature(VIEW, quakes, point({ uat: 'XX11', date }), periods)?.place;
    expect(at('2025-03-04')).toBe('XX11');
    expect(at('2026-01-02')).toBeUndefined();
  });
});
