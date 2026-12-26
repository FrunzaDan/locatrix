import { iconPath } from '../../../core/config/icon-loader';
import { CATEGORICAL, glyphInk, themedColor } from '../../../core/theme/palette';
import { drawMark, MapMark, MARK_SIDE, markIconsReady } from './marker-canvas';

describe('drawMark', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'Path2D',
      class {
        constructor(readonly path: string) {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  /** What is filled and stroked, with the colour it had. */
  function draw(mark: MapMark, theme: 'light' | 'dark' = 'light') {
    const fills: { color: string; path?: string }[] = [];
    const strokes: { color: string; dash: number[] }[] = [];
    let dash: number[] = [];
    const context = {
      fillStyle: '',
      strokeStyle: '',
      fill: (path?: { path: string }) => fills.push({ color: context.fillStyle, path: path?.path }),
      fillRect: () => fills.push({ color: context.fillStyle }),
      stroke: () => strokes.push({ color: context.strokeStyle, dash }),
      setLineDash: (d: number[]) => (dash = d),
      ...Object.fromEntries(
        ['save', 'restore', 'beginPath', 'arc', 'moveTo', 'lineTo', 'translate', 'scale'].map(
          (name) => [name, () => undefined],
        ),
      ),
    };
    drawMark(context as unknown as CanvasRenderingContext2D, mark, 0, 0, theme);
    return { fills, strokes };
  }

  const color = CATEGORICAL[0];

  it('draws a point as the map does: its disc, then the icon in the ink that reads on it', async () => {
    const mark: MapMark = { shape: 'disc', color, icon: 'train' };
    await markIconsReady([mark]);
    for (const theme of ['light', 'dark'] as const) {
      const disc = themedColor(color, theme);
      expect(draw(mark, theme).fills).toEqual([
        { color: disc, path: undefined },
        { color: glyphInk(disc, theme), path: iconPath('train') },
      ]);
    }
  });

  it('draws a plain dot without an icon', () => {
    expect(draw({ shape: 'disc', color }).fills).toHaveLength(1);
  });

  it("draws a ring with the icon in the ring's colour", async () => {
    const mark: MapMark = { shape: 'ring', color, icon: 'earthquake' };
    await markIconsReady([mark]);
    const { fills, strokes } = draw(mark);
    expect(strokes).toHaveLength(1);
    expect(fills.at(-1)).toEqual({ color, path: iconPath('earthquake') });
  });

  it('draws a ring as large as its number says, inside its square', () => {
    const radii: number[] = [];
    const context = {
      ...Object.fromEntries(
        ['save', 'restore', 'beginPath', 'fill', 'stroke'].map((name) => [name, () => undefined]),
      ),
      arc: (_x: number, _y: number, radius: number) => radii.push(radius),
    } as unknown as CanvasRenderingContext2D;
    drawMark(context, { shape: 'ring', color, radius: 4 }, 0, 0, 'light');
    drawMark(context, { shape: 'ring', color, radius: 400 }, 0, 0, 'light');
    expect([radii[0], radii[2]]).toEqual([4, MARK_SIDE / 2]);
  });

  it('draws a line, dashed where the map dashes it', () => {
    expect(draw({ shape: 'line', color }).strokes[0].dash).toEqual([]);
    expect(draw({ shape: 'dashes', color }).strokes[0].dash.length).toBeGreaterThan(0);
  });
});
