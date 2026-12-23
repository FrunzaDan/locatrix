// MapLibre's own evaluator (it comes with maplibre-gl): what an expression gives, not how it is written.
import { expression } from '@maplibre/maplibre-gl-style-spec';
import { Map as MapLibreMap } from 'maplibre-gl';
import { FeatureIcons } from '../../indicators/thing-icons';
import {
  headingOffset,
  iconSizeExpression,
  iconZoomFor,
  inkExpression,
  radiusExpression,
} from './feature-style';
import { countImage, discImage, drawIconsOnDemand, hasIcon, iconImage } from './map-icons';
import { MapFeatureLayer } from './map-types';

/** What MapLibre itself computes for an expression. */
function evaluate(value: unknown, properties: Record<string, unknown>, zoom = 12): unknown {
  const parsed = expression.createExpression(value, 'icon-image');
  if (parsed.result === 'error') {
    throw new Error(JSON.stringify(parsed.value));
  }
  return parsed.value.evaluate({ zoom } as never, { type: 'Point', properties } as never);
}

const byKind: FeatureIcons = {
  property: 'kind',
  icons: { tram: 'tram', bus: 'directions_bus' },
  fallback: null,
};
const layer = (over: Partial<MapFeatureLayer> = {}): MapFeatureLayer => ({
  id: 'l',
  kind: 'point',
  data: { type: 'FeatureCollection', features: [] },
  color: '#257de0',
  describe: () => [],
  icon: 'train',
  iconZoom: 8,
  ...over,
});

describe('map icons', () => {
  it('names the image by the icon and its colour, per feature where they differ', () => {
    expect(iconImage('train', '#ffffff')).toBe('lx-icon|train|#ffffff');
    const image = iconImage(byKind, ['match', ['get', 'kind'], 'tram', '#ffffff', '#191919']);
    expect(String(evaluate(image, { kind: 'tram' }))).toBe('lx-icon|tram|#ffffff');
    expect(String(evaluate(image, { kind: 'bus' }))).toBe('lx-icon|directions_bus|#191919');
  });

  it('leaves out the features without an icon', () => {
    expect(hasIcon('train')).toBeUndefined();
    expect(evaluate(hasIcon(byKind), { kind: 'tram' })).toBe(true);
    expect(evaluate(hasIcon(byKind), { kind: 'pier' })).toBe(false);
    expect(evaluate(hasIcon(byKind), {})).toBe(false);
  });

  it('keeps the icon readable on every disc', () => {
    // White on blue; ink on the yellow that white would drown in.
    expect(inkExpression('#257de0', 'light')).toBe('#ffffff');
    expect(inkExpression(['match', ['get', 'k'], 'a', '#f2a600', '#257de0'], 'light')).toEqual([
      'match',
      ['get', 'k'],
      'a',
      '#191919',
      '#ffffff',
    ]);
  });

  it('draws dots far out and the same dots with room for an icon close in', () => {
    const fixed = radiusExpression(layer());
    expect(evaluate(fixed, {}, 6)).toBe(5);
    expect(evaluate(fixed, {}, 12)).toBe(11);
    expect(evaluate(iconSizeExpression(layer()), {}, 7)).toBe(0);
    expect(evaluate(iconSizeExpression(layer()), {}, 12)).toBeCloseTo((11 * 1.35) / 24);
  });

  it('grows sized points by the same amount, so their order stays', () => {
    const sized = radiusExpression(layer({ sizeBy: { property: 'n', domain: [0, 10] } }));
    const at = (n: number, zoom: number) => evaluate(sized, { n }, zoom) as number;
    expect(at(10, 6) - at(0, 6)).toBe(10);
    expect(at(10, 12) - at(0, 12)).toBe(10);
  });

  it('does not grow a point that has no icon', () => {
    const radius = radiusExpression(layer({ icon: byKind }));
    expect(evaluate(radius, { kind: 'tram' }, 12)).toBe(11);
    expect(evaluate(radius, { kind: 'pier' }, 12)).toBe(5);
    expect(radiusExpression(layer({ icon: undefined }))).toBe(5);
  });

  it('shows icons of thousands of points only close in', () => {
    const zooms = [100, 900, 2500, 8000, 200000].map(iconZoomFor);
    expect(zooms).toEqual([...zooms].sort((a, b) => a - b));
  });

  it('puts the arrow just past the edge of the disc, to the north before it is turned', () => {
    const [x, y] = headingOffset(layer());
    // In the arrow's own pixels, which it is drawn 1.5 times as large as: 11 px of disc and a gap of 1.5.
    expect([x, y * 1.5]).toEqual([0, -12.5]);
  });

  it('shows the icons of a grouped layer from far out: none overlap there', () => {
    const grouped = layer({ group: true, iconZoom: 12 });
    expect(evaluate(radiusExpression(grouped), {}, 6)).toBe(11);
    expect(evaluate(radiusExpression(layer({ iconZoom: 12 })), {}, 6)).toBe(5);
    expect(evaluate(radiusExpression(grouped, 3), {}, 6)).toBe(14);
  });

  describe('drawn when the map asks', () => {
    /** The images a map gets for the ids it misses. */
    async function drawn(...ids: string[]): Promise<Map<string, ImageData>> {
      let resolve: ((id: string) => void | Promise<void>) | null = null;
      const images = new Map<string, ImageData>();
      drawIconsOnDemand({
        setMissingStyleImageResolver: (r: typeof resolve) => (resolve = r),
        hasImage: (id: string) => images.has(id),
        addImage: (id: string, image: ImageData) => images.set(id, image),
      } as unknown as MapLibreMap);
      for (const id of ids) {
        await resolve!(id);
      }
      return images;
    }

    const written: string[] = [];
    beforeEach(() => {
      written.length = 0;
      vi.stubGlobal('Path2D', class {});
      const context = {
        save: () => undefined,
        restore: () => undefined,
        scale: () => undefined,
        translate: () => undefined,
        beginPath: () => undefined,
        arc: () => undefined,
        fill: () => written.push(context.fillStyle),
        fillText: (text: string) => written.push(`${text} ${context.fillStyle}`),
        measureText: (text: string) => ({
          width: 7 * text.length,
          actualBoundingBoxAscent: 8,
          actualBoundingBoxDescent: 0,
        }),
        getImageData: (_x: number, _y: number, width: number, height: number) => ({
          width,
          height,
        }),
        fillStyle: '',
      };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('adds the icon in its colour, three times as fine', async () => {
      const id = String(iconImage('train', '#ffffff'));
      const images = await drawn(id);
      expect(images.get(id)).toEqual({ width: 72, height: 72 });
      expect(written).toEqual(['#ffffff']);
    });

    it('adds an icon on a ringed disc, and a count written as the page writes numbers', async () => {
      const disc = String(evaluate(discImage('train', '#257de0', '#ffffff', '#191919'), {}));
      const count = String(evaluate(countImage(['get', 'n'], '#ffffff'), { n: 1234 }));
      const images = await drawn(disc, count);
      expect([...images.keys()]).toEqual([disc, count]);
      expect(written).toEqual(['#191919', '#257de0', '#ffffff', '1,234 #ffffff']);
    });

    it('leaves every other missing image to the map', async () => {
      expect((await drawn('basemap-shield', 'lx-icon|no_such_icon|#ffffff')).size).toBe(0);
    });
  });
});
