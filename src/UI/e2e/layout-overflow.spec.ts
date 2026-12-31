import type { Page } from '@playwright/test';
import { expect, published, test } from './fixtures';

// No page scrolls sideways (ADR-0081). The shell clips the content column as a safety net (`overflow-x: clip`); this
// check ignores that clip and looks at every element: one that is not inside a scroll box (an ancestor with its own
// overflow-x) and reaches past the column's right edge is a layout bug the clip would only hide. English build only
// (the Romanian build has its own, longer words and runs the same pages through the same code).

const WIDTHS = [1440, 1024, 390];

/** The first place of a level (smoke.spec.ts picks the same way: no id or country in the code). */
const first = (level: string): string => {
  const entity = published.entities().find((e) => e.level === level);
  if (!entity) {
    throw new Error(`The published data has no ${level} to open`);
  }
  return entity.id;
};

/** The first `count` places of a level, joined with commas. */
const firstOf = (level: string, count: number): string =>
  published
    .entities()
    .filter((e) => e.level === level)
    .slice(0, count)
    .map((e) => e.id)
    .join(',');

const pages = (): { name: string; path: string }[] => [
  { name: 'dashboard', path: 'dashboard' },
  { name: 'place (county)', path: `places/${first('nuts3')}` },
  { name: 'place (locality)', path: `places/${first('lau')}` },
  { name: 'correlation 2D', path: 'analytics?tab=correlation' },
  { name: 'correlation 3D', path: 'analytics?tab=correlation3d' },
  { name: 'explore', path: 'explore' },
  { name: 'datasets', path: 'datasets' },
  { name: 'about', path: 'about' },
  { name: 'find', path: 'find' },
  { name: 'compare', path: `compare?places=${firstOf('lau', 3)}` },
];

/** Elements that reach more than 1 px past the content column's right edge, outside every scroll box. */
async function offenders(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const column = document.querySelector('.content');
    if (!column) {
      return ['no .content column'];
    }
    const limit =
      Math.min(column.getBoundingClientRect().right, document.documentElement.clientWidth) + 1;
    const name = (el: Element) =>
      el.tagName.toLowerCase() +
      (typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/)[0]
        : '');
    const found: string[] = [];
    for (const el of Array.from(column.querySelectorAll('*'))) {
      const box = el.getBoundingClientRect();
      if (!box.width || box.right <= limit) {
        continue;
      }
      let hidden = false;
      for (let a: Element | null = el; a && a !== column; a = a.parentElement) {
        const style = getComputedStyle(a);
        const own = a === el;
        if (
          style.position === 'fixed' ||
          style.visibility === 'hidden' ||
          style.display === 'none' ||
          (!own && style.display !== 'inline' && style.overflowX !== 'visible') ||
          (own && style.clip !== 'auto' && style.position === 'absolute')
        ) {
          hidden = true;
          break;
        }
      }
      if (hidden) {
        continue;
      }
      const path: string[] = [];
      for (let a: Element | null = el; a && a !== column && path.length < 5; a = a.parentElement) {
        path.unshift(name(a));
      }
      found.push(`right=${Math.round(box.right)} (limit ${Math.round(limit)}) ${path.join(' > ')}`);
    }
    return found.slice(0, 8);
  });
}

// One test per page: ten pages in one test ran out of its 60 s when the whole suite kept the machine busy.
for (const width of WIDTHS) {
  for (const { name, path } of pages()) {
    test(`no sideways scroll at ${width} px: ${name}`, { tag: '@smoke' }, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(1500);
      const failures = await offenders(page);
      expect(failures, failures.join('\n')).toEqual([]);
    });
  }
}
