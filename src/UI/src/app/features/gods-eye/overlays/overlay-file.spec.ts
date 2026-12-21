import { testOverlay } from '../../../testing/fake-data-source';
import { isPartialFile, partialFileNote } from './overlay-file';

describe('an overlay file next to its layer', () => {
  const tiles = { path: 't.pmtiles', layer: 't', minZoom: 0, maxZoom: 9 };

  it('is partial when the catalog counts fewer features in it than in the layer', () => {
    const info = testOverlay({ tiles, featureCount: 100_000, fileFeatureCount: 99_999 });
    expect(isPartialFile(info)).toBe(true);
    expect(partialFileNote(info)).toContain('Only a part or an overview of the layer');
    expect(partialFileNote(info)).toContain('100,000');
  });

  it('is not called partial when it holds them all, however small, when nothing is known or without tiles', () => {
    expect(
      isPartialFile(
        testOverlay({ tiles, featureCount: 1000, fileFeatureCount: 1000, byteSize: 9 }),
      ),
    ).toBe(false);
    expect(isPartialFile(testOverlay({ tiles, featureCount: 100_000 }))).toBe(false);
    expect(partialFileNote(testOverlay({ featureCount: 100_000, byteSize: 10 }))).toBe('');
  });
});
