import type { Page } from '@playwright/test';
import { expect, param, test } from './fixtures';

// The correlation tabs' example questions (published `content/<CC>.examples.<language>.json`, ADR-0063, ADR-0065) are
// links. Every one must open on the published data exactly as written: no period, indicator or level replaced (no link
// notice, the URL unchanged), at least three places, and the example's notes shown.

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

// Every example opens as written. The list is read from the page, so the examples are split into parts by position
// (every PARTS-th one): the parts run in parallel on the workers, and a failure names its example in the step.
const PARTS = { correlation: 6, correlation3d: 2 } as const;

test('the example lists have the expected size and two-source examples', async ({ page }) => {
  const two = await examplesOf(page, 'correlation');
  expect(two.length).toBeGreaterThanOrEqual(50);
  expect(two.filter((e) => TWO_SOURCES.test(e.title))).toHaveLength(8);
  expect((await examplesOf(page, 'correlation3d')).length).toBeGreaterThanOrEqual(10);
});

for (const [tab, parts] of Object.entries(PARTS)) {
  const kind = tab === 'correlation' ? 'two-indicator' : 'three-indicator';
  for (let part = 0; part < parts; part++) {
    test(`${kind} example questions open as written, with their notes (part ${part + 1} of ${parts})`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      const mine = (await examplesOf(page, tab)).filter((_, i) => i % parts === part);
      expect(mine.length).toBeGreaterThan(0);
      for (const { title, search } of mine) {
        expect(new URLSearchParams(search).get('tab')).toBe(tab);
        await test.step(title, () => opensAsWritten(page, title, search));
      }
    });
  }
}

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
