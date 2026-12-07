import type { Page } from '@playwright/test';
import { expect, param, test } from './fixtures';

// The correlation tabs' example questions (published `content/<CC>.examples.<language>.json`, ADR-0063, ADR-0065) are
// links. Each kind opens on the published data exactly as written: no period, indicator or level replaced (no link
// notice, the URL unchanged), at least three places, and the example's notes shown. Every example against the
// published files: src/app/features/analytics/correlation/correlation-examples.published.spec.ts.

const PARAMS = ['tab', 'x', 'xperiod', 'y', 'yperiod', 'level'] as const;

// "Same thing, two sources" examples (line: 'identity'): the 45° line's label under the chart and a reading about
// agreement. Recognised by their titles (the link carries no flag: the template decides).
const TWO_SOURCES =
  /OpenStreetMap|Ministry of Health|and the (2021 )?census|INS and (CNAS|Eurostat)/;

async function examplesOf(page: Page, tab: string): Promise<{ title: string; search: string }[]> {
  await page.goto(`analytics?tab=${tab}`);
  const panel = page.locator('lx-correlation-panel');
  await panel.getByText('Example questions').click();
  const links = panel.locator('a.example');
  await expect(links.first()).toBeVisible();
  return links.evaluateAll((anchors) =>
    anchors.map((a) => ({
      title: a.querySelector('.example-title')?.textContent?.trim() ?? '',
      search: new URL((a as HTMLAnchorElement).href).search,
    })),
  );
}

async function opensAsWritten(page: Page, title: string, search: string): Promise<void> {
  const expected = new URLSearchParams(search);
  const panel = page.locator('lx-correlation-panel');
  await page.goto(`analytics${search}`);
  const lookFor = panel.locator('.look-for');
  await expect(lookFor, title).toContainText(title);
  await expect(lookFor).toContainText('What to look for');
  await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
  const names = [
    ...PARAMS,
    ...(expected.has('z') ? ['z', 'zperiod'] : []),
    ...(expected.has('yfrom') ? ['yfrom'] : []),
  ];
  for (const name of names) {
    expect(param(page, name), `${title}: ${name}`).toBe(expected.get(name));
  }
  const n = await panel.locator('.stat', { hasText: 'Places (n)' }).locator('.value').textContent();
  expect(Number((n ?? '').replace(/\D/g, '')), `${title}: places`).toBeGreaterThanOrEqual(3);
  await expect(panel.locator('.reading-lines li').first()).toBeVisible();
  const key = panel.locator('.identity-key');
  if (TWO_SOURCES.test(title)) {
    await expect(key, `${title}: 45° line label`).toContainText('Dashed line at 45°');
    await expect(panel.locator('.reading-lines')).toContainText('Above the line');
    await expect(panel.locator('.reading-lines')).not.toContainText('trend line');
    // No trend line, so no R² and no "linear association" (ADR-0042: agreement, r for information only).
    await expect(panel.locator('.stat', { hasText: 'R²' }), `${title}: no R²`).toHaveCount(0);
    await expect(panel.locator('.stats')).not.toContainText('linear association');
  } else {
    await expect(key, `${title}: no 45° line`).toHaveCount(0);
  }
}

// One example of each kind opens as written in the browser: a two-indicator one with a trend line, a two-source one
// (45° line), one with Y's % change (`yfrom`) when published, and a three-indicator one. That every published example
// is offered and has at least three places is checked over the published files by the unit test
// correlation-examples.published.spec.ts (ADR-0072: exhaustive loops leave the browser).
test('one example of each kind opens as written, with its notes', async ({ page }) => {
  const two = await examplesOf(page, 'correlation');
  const kinds = [
    two.find((e) => !TWO_SOURCES.test(e.title) && !new URLSearchParams(e.search).has('yfrom')),
    two.find((e) => TWO_SOURCES.test(e.title)),
    two.find((e) => new URLSearchParams(e.search).has('yfrom')),
    (await examplesOf(page, 'correlation3d'))[0],
  ].filter((e) => e !== undefined);
  expect(kinds.length).toBeGreaterThanOrEqual(3);
  for (const { title, search } of kinds) {
    await test.step(title, () => opensAsWritten(page, title, search));
  }
});

// Wave 19: the "Hard questions" theme has examples on both tabs, under its own chip.
test('the hard questions have their own theme chip on both tabs', async ({ page }) => {
  for (const tab of ['correlation', 'correlation3d']) {
    await examplesOf(page, tab);
    const panel = page.locator('lx-correlation-panel');
    const chip = panel.locator('.theme-chip', { hasText: 'Hard questions' });
    await expect(chip, tab).toHaveCount(1);
    const n = Number(((await chip.textContent()) ?? '').trim().split(/\s+/).at(-1));
    expect(n, tab).toBeGreaterThanOrEqual(3);
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    const cards = panel.locator('a.example');
    await expect(cards).toHaveCount(n);
    for (const theme of await cards.locator('.example-theme').allTextContents()) {
      expect(theme.trim(), tab).toBe('Hard questions');
    }
  }
});

test('picking an example sets the view and marks it', async ({ page }) => {
  await page.goto('analytics?tab=correlation');
  const panel = page.locator('lx-correlation-panel');
  await panel.getByText('Example questions').click();
  const first = panel.locator('a.example').first();
  const title = (await first.locator('.example-title').textContent())?.trim() ?? '';
  await first.click();
  await expect(panel.locator('.look-for')).toContainText(title);
  await expect(first).toHaveAttribute('aria-current', 'true');
  expect(param(page, 'tab')).toBe('correlation');
});

test('the 3D tab draws a rotatable chart and reads the partial correlation', async ({ page }) => {
  await page.goto('analytics?tab=correlation3d');
  const panel = page.locator('lx-correlation-panel');
  await expect(page.getByRole('tab', { name: /Correlation \(3D\)/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel.locator('lx-scatter3d-chart canvas').first()).toBeVisible();
  await expect(panel.locator('.hint', { hasText: 'Drag to turn the chart' })).toBeVisible();
  await expect(panel.locator('.stat', { hasText: 'Partial r' })).toBeVisible();
  await expect(panel.locator('.reading-lines')).toContainText('held fixed');
  expect(param(page, 'z')).not.toBeNull();
});
