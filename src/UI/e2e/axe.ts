import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';

/** The WCAG 2.0–2.2 A/AA rule sets of axe-core (dev-only, MPL-2.0; owner 2026-12-03). */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Fails with each violation's rule and first selectors (shared by a11y-axe.spec.ts and i18n.spec.ts). With `within`,
 * only those parts of the page are checked: for a spec about one part of a page that another spec audits whole
 * (ADR-0072: axe over the ~47k-element place page took 40–100 s per test). axe skips what is not shown: on the place
 * page only the open tab's panel (the others carry `hidden`) is audited, so a spec opens each tab it audits.
 */
export async function audit(page: Page, ...within: Locator[]): Promise<void> {
  // Contrast is judged on the settled page: wait for enter animations (fades) to end; spinners loop and are skipped.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  let builder = new AxeBuilder({ page }).withTags(TAGS);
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
