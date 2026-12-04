import type { Page } from '@playwright/test';
import { expect, param, test } from './fixtures';

// The correlation tabs' example questions (environments/correlation-templates.ts) are links. Every one must open on
// the published data exactly as written: no period, indicator or level replaced (no link notice, the URL unchanged),
// at least three places, and the example's notes shown.

const PARAMS = ['tab', 'x', 'xperiod', 'y', 'yperiod', 'level'] as const;

// "Same thing, two sources" examples (line: 'identity'): the 45° line's label under the chart and a reading about
// agreement. Recognised by their titles (the link carries no flag: the template decides).
const TWO_SOURCES = /OpenStreetMap|Ministry of Health/;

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

test('every two-indicator example question opens as written, with its notes', async ({ page }) => {
  test.setTimeout(480_000);
  const examples = await examplesOf(page, 'correlation');
  expect(examples.length).toBeGreaterThanOrEqual(30);
  expect(examples.filter((e) => TWO_SOURCES.test(e.title))).toHaveLength(4);
  for (const { title, search } of examples) {
    expect(new URLSearchParams(search).get('tab')).toBe('correlation');
    await test.step(title, () => opensAsWritten(page, title, search));
  }
});

test('every three-indicator example question opens as written, with its notes', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const examples = await examplesOf(page, 'correlation3d');
  expect(examples.length).toBeGreaterThanOrEqual(6);
  for (const { title, search } of examples) {
    expect(new URLSearchParams(search).get('tab')).toBe('correlation3d');
    await test.step(title, () => opensAsWritten(page, title, search));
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
