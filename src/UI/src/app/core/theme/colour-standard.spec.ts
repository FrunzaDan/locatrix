/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import * as palette from './palette';

/**
 * The colour standard of the whole site (ADR-0095, owner): a colour that stands for a value is on one scale, dark red →
 * red → orange → yellow → green → dark green (yellow low → green high where no side is better). Other hues only tell
 * things apart (places, parties, transport modes). If a test here fails, use the scale (`ratingColor`, `aboveArm`,
 * `SEQUENTIAL`, `indicatorScale`): don't widen a list below unless the owner decided it, with the ADR amended.
 */

/** Exports of `palette.ts` that colour values: every one must stay between red and green. */
const VALUE_COLOURS = [
  'RATING',
  'RATING_DARK',
  'RATING_SAME',
  'SEQUENTIAL',
  'BELOW_YELLOWS',
  'ABOVE_SAME',
  'BIVARIATE_ABOVE',
  'BIVARIATE_RATED',
  'BIVARIATE_BOTH_RATED',
  'STATUS',
];

/** Exports that name things, or mark a sensitive indicator (violet, ADR-0048): never better, worse, high or low. */
const NAMING_COLOURS = [
  'CATEGORICAL',
  'CATEGORICAL_DARK',
  'CATEGORY_VALUES',
  'OWN_COLOR_DARK',
  'SEQUENTIAL_NEUTRAL',
  'SEQUENTIAL_NEUTRAL_DARK',
  'NATURE_GREENS',
  'NATURE_GREENS_DARK',
];

/** Exports without a hue: chrome, no data, "other". */
const GREYS = [
  'NO_DATA',
  'NO_DATA_DARK',
  'CATEGORY_OTHER',
  'CATEGORY_OTHER_DARK',
  'CHART_INK',
  'CHART_INK_DARK',
  'MAP_INK',
  'MAP_INK_DARK',
];

/** The files that may use a naming colour, and what it names there. */
const NAMING_FILES: Readonly<Record<string, string>> = {
  'features/analytics/clusters/clusters-model.ts': 'violet: sensitive indicators',
  'features/analytics/compare/compare-panel.component.ts': 'places compared',
  'features/analytics/compare/compare-places.ts': 'places compared',
  'features/analytics/correlation/linked/correlation-linked.component.ts': 'the place picked',
  'features/analytics/gaps/gaps-panel.component.ts': 'one line alone',
  'features/analytics/gaps/lorenz-chart.component.ts': 'one line alone',
  'features/analytics/groups/groups-grouping.ts': 'groups of places',
  'features/dashboard/bar-list/bar-list.component.ts': 'bars without a reference',
  'features/embed/embed-chart.component.ts': 'one line alone',
  'features/explore/explore-place-panel.service.ts': 'one line alone',
  'features/gods-eye/area/area-map.ts': 'the area drawn',
  'features/gods-eye/follow/gods-eye-follow.service.ts': 'the vehicle followed',
  'features/gods-eye/timetable/timetable-clock.service.ts': 'trains',
  'features/gods-eye/transit/transit-map.ts': 'transport modes',
  'features/place/overview/distribution/place-distribution.component.ts': 'the parent place',
  'features/place/overview/place-overview.component.ts': 'one line alone',
  'features/place/twins/twins.ts': 'places compared; violet: sensitive indicators',
  'shared/charts/chart-theme.ts': 'the default order of series',
  'shared/charts/scatter-chart/scatter-chart.component.ts': 'dots without a reference',
  'shared/charts/scatter3d-chart/scatter3d-chart.component.ts': 'dots without a reference',
  'shared/charts/sparkline/sparkline.component.ts': 'one line alone',
  'shared/colour/color-scale.ts': 'violet: sensitive indicators',
  'shared/map/overlay-format.ts': 'map layers and their kinds',
  'shared/share/share-card.ts': 'the brand strip',
};

const NAMING_USE =
  /\b(CATEGORICAL\w*|categoricalColor|CATEGORY_VALUES|SEQUENTIAL_NEUTRAL\w*|NATURE_GREENS\w*)\b/;

const APP = join('src', 'app');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'testing' ? [] : files(p);
    return /\.(ts|scss|html)$/.test(e.name) && !e.name.endsWith('.spec.ts') ? [p] : [];
  });
}

/** Without comments, so a colour may be explained in words. */
function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '))
    .replace(/(^|\s)\/\/.*$/gm, '$1');
}

function hexes(value: unknown): string[] {
  if (typeof value === 'string') return /^#[0-9a-f]{6}$/i.test(value) ? [value] : [];
  if (value instanceof Map) return [...value].flat().flatMap(hexes);
  return value && typeof value === 'object' ? Object.values(value).flatMap(hexes) : [];
}

function hueAndChroma([r, g, b]: readonly number[]): { hue: number; chroma: number } {
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (chroma === 0) return { hue: 0, chroma };
  const h = max === r ? (g - b) / chroma : max === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
  return { hue: (h * 60 + 360) % 360, chroma };
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe('colour standard (ADR-0095)', () => {
  const coloured = Object.entries(palette).filter(([, v]) => hexes(v).length > 0);

  it('sorts every colour of the palette into values, names or greys', () => {
    const known = [...VALUE_COLOURS, ...NAMING_COLOURS, ...GREYS].sort();
    expect(coloured.map(([name]) => name).sort()).toEqual(known);
  });

  it('keeps every colour of a value between red and green: no blue, teal, violet or pink', () => {
    const off = coloured
      .filter(([name]) => VALUE_COLOURS.includes(name))
      .flatMap(([name, v]) => hexes(v).map((hex) => ({ name, hex, ...hueAndChroma(rgb(hex)) })))
      .filter((c) => c.hue > 150 && c.hue < 345);
    expect(off).toEqual([]);
  });

  it('keeps the scale in its order: red, orange, yellow, green, and yellow to green for low to high', () => {
    for (const scale of [palette.RATING, palette.RATING_DARK, palette.SEQUENTIAL]) {
      // Reds sit on both sides of 0°.
      const hues = scale.map((c) => (hueAndChroma(rgb(c)).hue + 30) % 360);
      expect(hues[hues.length - 1]).toBeGreaterThan(140);
      hues.slice(1).forEach((h, i) => expect(h).toBeGreaterThanOrEqual(hues[i] - 6));
    }
    expect(palette.SEQUENTIAL[0]).toBe(palette.RATING_SAME);
    expect(palette.SEQUENTIAL.every((c) => (palette.RATING as readonly string[]).includes(c))).toBe(
      true,
    );
  });

  it('keeps greys grey', () => {
    const tinted = coloured
      .filter(([name]) => GREYS.includes(name))
      .flatMap(([name, v]) => hexes(v).map((hex) => ({ name, hex, ...hueAndChroma(rgb(hex)) })))
      .filter((c) => c.chroma > 16);
    expect(tinted).toEqual([]);
  });

  it('writes no colour outside palette.ts and styles.scss', () => {
    const own = join(APP, 'core', 'theme', 'palette.ts');
    const found = files(APP)
      .filter((f) => f !== own)
      .flatMap((f) =>
        code(f)
          .split('\n')
          .flatMap((line, i) => {
            const at = `${f}:${i + 1} ${line.trim()}`;
            // `#000` is a mask's "show" (no colour is drawn); `&#…;` is a character.
            const hex = /(?<![&\w/])#(?!000\b)([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b(?!-)/i;
            const raw =
              (!/(href|routerLink|fragment|url)\b/.test(line) && hex.test(line)) ||
              /\b(hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]/.test(line);
            const tinted = [...line.matchAll(/\brgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/g)].some(
              (m) => hueAndChroma(m.slice(1, 4).map(Number)).chroma > 32,
            );
            const named =
              /\b(color|colour|background|background-color|fill|stroke|border-color)['"]?\s*:\s*['"]?(red|orange|yellow|green|blue|teal|cyan|purple|violet|pink|magenta|indigo|navy|lime)\b/.test(
                line,
              );
            return raw || tinted || named ? [at] : [];
          }),
      );
    expect(found, `use palette.ts or a --lx-* token:\n${found.join('\n')}`).toEqual([]);
  });

  it('uses the naming colours only where they name something', () => {
    const users = files(APP)
      .filter(
        (f) => f.endsWith('.ts') && !f.endsWith(`${sep}palette.ts`) && NAMING_USE.test(code(f)),
      )
      .map((f) =>
        f
          .slice(APP.length + 1)
          .split(sep)
          .join('/'),
      );
    expect(
      users.sort(),
      'a value takes the rating scale (ratingColor, aboveArm, SEQUENTIAL), never a category colour',
    ).toEqual(Object.keys(NAMING_FILES).sort());
  });
});
