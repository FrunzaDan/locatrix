import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, showEveryPlaceTab } from './fixtures';

/** The WCAG 2.0–2.2 A/AA rule sets of axe-core (dev-only, MPL-2.0; owner 2026-12-03). */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Fails with each violation's rule and first selectors (shared by a11y-axe.spec.ts and i18n.spec.ts). With `within`,
 * only those parts of the page are checked: for a spec about one part of a page that another spec audits whole
 * (ADR-0072: axe over the ~47k-element place page took 40–100 s per test). axe skips what is not shown: on the place
 * page only the open tab's panel (the others carry `hidden`) is audited, so a spec opens each tab it audits.
 */
export async function audit(page: Page, ...within: Locator[]): Promise<void> {
  // Contrast is judged on the settled page: wait for enter animations (fades) to end, those of rows that render after
  // their data too; spinners loop and are skipped. It asks each animation's state: Chromium leaves the `finished`
  // promise of an animation open now and then though it has ended, and the audit hung on it (2026-12-24).
  await page.evaluate(async () => {
    const moving = () =>
      document
        .getAnimations()
        .some((a) => a.playState !== 'finished' && a.effect?.getTiming().iterations !== Infinity);
    const until = performance.now() + 30_000;
    while (moving() && performance.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  });
  // At the top of the page nothing has scrolled under the sticky top bar, which axe would count as a covered target;
  // the reader's scroll is put back afterwards, so the test goes on where it was.
  const scrolled = await page.evaluate(() => {
    const at = { x: window.scrollX, y: window.scrollY };
    window.scrollTo(0, 0);
    return at;
  });
  // One axe.run in the page (legacy mode) that keeps only the violations' nodes: the default (axe.runPartial, then
  // finishRun in a blank page) hands every passing node to Node.js, ~1.4 GB of heap and 35–50 s on the ~100k-element
  // place page, against 10 s and ~100 MB (2026-12-14). Same rules, same parts, every violation; the app draws no iframe
  // (it only prints embed code), and cross-origin frames are the one thing legacy mode skips. `options` replaces the
  // options object, so it goes before `withTags`.
  let builder = new AxeBuilder({ page })
    .options({ resultTypes: ['violations'] })
    .withTags(TAGS)
    .setLegacyMode();
  if (within.length > 0) {
    const scope = 'data-lx-axe-scope';
    // Only this call's parts: a page audited part by part (one place-page tab, then another) is not audited twice.
    await page.evaluate(
      (name) => document.querySelectorAll(`[${name}]`).forEach((el) => el.removeAttribute(name)),
      scope,
    );
    // A part the page does not have (Two sources without findings) is skipped; at least one must be there.
    let marked = 0;
    for (const part of within) {
      const count = await part.count();
      expect(count, 'a part to audit matches one element').toBeLessThanOrEqual(1);
      if (count === 1) {
        await part.evaluate((el, name) => el.setAttribute(name, ''), scope);
        marked++;
      }
    }
    expect(marked, 'parts of the page to audit').toBeGreaterThan(0);
    builder = builder.include(`[${scope}]`);
  }
  const result = await builder.analyze();
  await page.evaluate(({ x, y }) => window.scrollTo(x, y), scrolled);
  const summary = result.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n` +
      v.nodes
        .slice(0, 5)
        .map((n) => `    ${n.target.join(' ')}`)
        .join('\n'),
  );
  expect(summary, summary.join('\n')).toEqual([]);
}

/**
 * axe over the whole place page: every tab's panel shown at once (axe skips hidden ones). Open the Data tab before:
 * the file of "Two sources" loads only then.
 */
export async function auditWholePlacePage(page: Page): Promise<void> {
  const hide = await showEveryPlaceTab(page);
  await expect(page.locator('#place-tab-panels > div.tab-panel[hidden]')).toHaveCount(0);
  await audit(page);
  await hide();
}
