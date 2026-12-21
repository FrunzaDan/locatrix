/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * One design scale for the whole site (`:root` in `styles.scss`): text sizes, corners and floating shadows are tokens,
 * and font weights are 400, 500, 600 or 700. A raw value in a stylesheet or a component's `styles` fails here, so the
 * scale does not drift back into two dozen sizes.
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
