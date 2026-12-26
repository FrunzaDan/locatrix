/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/**
 * One design scale for the whole site (`:root` in `styles.scss`): text sizes, corners and floating shadows are tokens,
 * and font weights are 400, 500, 600 or 700. A raw value in a stylesheet or a component's `styles` fails here, so the
 * scale does not drift back into two dozen sizes. Spaces and the window widths where a layout changes are steps too.
 */
const RULES: readonly { readonly what: string; readonly raw: RegExp }[] = [
  { what: 'font-size: use --lx-fs-*', raw: /(?:^|[;{])\s*font-size: [\d.]+(px|rem);/ },
  {
    what: 'border-radius: use --lx-radius*, 999px or 50%',
    raw: /(?:^|[;{])\s*border-radius: (?!999px).*\dpx/,
  },
  {
    what: 'font-weight: 400, 500, 600 or 700',
    raw: /(?:^|[;{])\s*font-weight: (?!(400|500|600|700|inherit);)/,
  },
  {
    what: 'box-shadow: use --lx-shadow-sm, -md or -lg',
    raw: /(?:^|[;{])\s*box-shadow: 0 \d+px \d+px (var\(--lx-shadow\)|rgba)/,
  },
];

/** Paddings, margins and gaps, in px. */
const SPACES = new Set([0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 32, 48]);
/** Window widths where a layout changes: phone, large phone, tablet, small laptop (`.02`: the same width from above). */
const WIDTHS = new Set(['600', '760', '960', '1200', '760.02', '960.02', '1200.02']);
/** Lengths that line something up with an icon, a marker or a field, and widths one component alone needs. */
const OWN_SPACES = [
  'styles.scss: padding: 0 34px 0 10px',
  'sidebar.component.scss: ',
  'gallery-overlays.component.scss: padding-inline-start: 38px',
  'gallery-topics.component.scss: padding: 4px 0 16px 28px',
  'gods-eye-overlay-list.component.scss: margin: 0 0 6px 46px',
  'gods-eye-overlay-list.component.scss: padding-inline: 10px',
  'gods-eye-overlay-list.component.scss: margin: 5px',
  'gods-eye-transit.component.scss: margin: 2px 0 8px 46px',
  'gods-eye-timetable.component.scss: margin: 2px 0 8px 46px',
  'gods-eye-vehicle-card.component.scss: padding: 3px 0 3px calc',
  'place-dossier.component.scss: padding-right: 76px',
  'find-near.component.scss: padding-top: 13px',
  'place-themes.component.scss: padding: 8px 0 16px 28px',
  'on-this-page-list.component.scss: padding-left: 28px',
];
const OWN_WIDTHS = ['shell.component.scss: 420', 'shell.component.scss: 340'];

function styleFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return styleFiles(p);
    return e.name.endsWith('.scss') || e.name.endsWith('.component.ts') ? [p] : [];
  });
}

describe('design scale', () => {
  it('takes text sizes, corners, weights and shadows from the shared tokens', () => {
    const files = [join('src', 'styles.scss'), ...styleFiles(join('src', 'app'))];
    expect(files.length).toBeGreaterThan(100);
    const found = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .flatMap((line, i) =>
          RULES.filter((r) => r.raw.test(line)).map(
            (r) => `${f}:${i + 1} ${line.trim()} (${r.what})`,
          ),
        ),
    );
    expect(found, found.join('\n')).toEqual([]);
  });

  it('takes paddings, margins and gaps from one row of steps', () => {
    const files = [join('src', 'styles.scss'), ...styleFiles(join('src', 'app'))];
    const found = files.flatMap((f) =>
      [
        ...readFileSync(f, 'utf8').matchAll(
          /(?:^|[;{])\s*((?:padding|margin|gap|row-gap|column-gap)[a-z-]*: [^;{}]+);/gm,
        ),
      ]
        // Negative lengths move a mark onto its line: not a space.
        .filter((m) =>
          [...m[1].matchAll(/(?<![\d.-])(\d+(?:\.\d+)?)px/g)].some(
            (l) => !SPACES.has(Number(l[1])),
          ),
        )
        .map((m) => `${basename(f)}: ${m[1]}`)
        .filter((line) => !OWN_SPACES.some((own) => line.startsWith(own))),
    );
    expect(found, found.join('\n')).toEqual([]);
  });

  it('changes layout at four window widths', () => {
    const files = [join('src', 'styles.scss'), ...styleFiles(join('src', 'app'))];
    const found = files.flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/@media[^{]*?\((?:min|max)-width: ([\d.]+)px/g)]
        .filter((m) => !WIDTHS.has(m[1]))
        .map((m) => `${basename(f)}: ${m[1]}`)
        .filter((line) => !OWN_WIDTHS.includes(line)),
    );
    expect(found, found.join('\n')).toEqual([]);
  });

  it('leaves the size of section headings to their rank (h2 in styles.scss)', () => {
    // A small caps label (`--lx-fs-sm`) is the one other look a heading may have.
    const found = styleFiles(join('src', 'app')).flatMap((f) =>
      [
        ...readFileSync(f, 'utf8').matchAll(
          /(?:^|[\s>])h2 \{[^{}]*?font-size: (?!var\(--lx-fs-sm\))[^;]+;/g,
        ),
      ].map((m) => `${f}: ${m[0].trim()}`),
    );
    expect(found, found.join('\n')).toEqual([]);
  });
});
