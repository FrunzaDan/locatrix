/// <reference types="node" />
import { Dirent, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Guards the initial-bundle budget (wave F2): the form-field defaults and ECharts configuration are provided by the
 * components that use them, not the root. A component that forgets its provider silently looks different (form
 * fields) or fails to draw (charts), so every such component must list it.
 */
const APP = join('src', 'app');

/** Component files whose provider sits on an ancestor, by `.component.ts` path relative to `src/app`. */
const ANCESTOR_PROVIDES: Readonly<Record<string, string>> = {
  // Used only inside the analytics page, whose component lists FORM_FIELD_DEFAULTS (its file was at the line limit).
  'features/analytics/compare/compare-panel.component.ts': 'analytics.component.ts',
  'features/analytics/standouts/standouts-panel.component.ts': 'analytics.component.ts',
};

function componentFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e: Dirent) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return componentFiles(p);
    return e.name.endsWith('.component.ts') ? [p] : [];
  });
}

function templateOf(ts: string, source: string): string {
  const html = ts.replace(/\.ts$/, '.html');
  try {
    return readFileSync(html, 'utf8');
  } catch {
    return source;
  }
}

function missing(marker: RegExp, provider: string): string[] {
  return componentFiles(APP)
    .filter((f) => !f.endsWith('.spec.ts'))
    .filter((f) => {
      const source = readFileSync(f, 'utf8');
      if (!marker.test(templateOf(f, source))) return false;
      const rel = relative(APP, f);
      if (ANCESTOR_PROVIDES[rel] && provider === 'FORM_FIELD_DEFAULTS') {
        const parent = readFileSync(join(f, '..', '..', ANCESTOR_PROVIDES[rel]), 'utf8');
        return !parent.includes(provider);
      }
      return (
        !new RegExp(`providers:\\s*\\[[^\\]]*\\b${provider}\\b`).test(source) &&
        !(provider === 'ECHARTS_PROVIDER' && source.includes('provideEchartsCore'))
      );
    })
    .map((f) => relative(APP, f));
}

describe('providers kept out of the root (initial bundle)', () => {
  it('every component with a mat-form-field lists FORM_FIELD_DEFAULTS', () => {
    expect(missing(/<mat-form-field/, 'FORM_FIELD_DEFAULTS')).toEqual([]);
  });

  it('every component with the echarts directive lists ECHARTS_PROVIDER (or its own provideEchartsCore)', () => {
    expect(missing(/^\s*echarts\b|\[echarts\]|\becharts\s*$/m, 'ECHARTS_PROVIDER')).toEqual([]);
  });
});
