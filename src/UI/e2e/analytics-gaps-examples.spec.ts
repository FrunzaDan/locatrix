import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, param, test } from './fixtures';

// The Gaps tab's example questions (wave 21, ADR-0070: the optional `gaps` member of the published
// `content/<CC>.examples.<language>.json`). Every one must open on the published data exactly as written: the keys it
// names kept (no link notice), the measures table drawn, "What to look for" shown and its card marked. Opening one by
// keyboard works like a click.

interface PublishedGapsExample {
  id: string;
  title: string;
  indicator: { datasetId: string; indicatorId: string };
  level: string;
  catchUp?: boolean;
  change?: string;
}

const EXAMPLES =
  (
    JSON.parse(
      readFileSync(
        join(
          __dirname,
          '..',
          'dist',
          'locatrix-web',
          'browser',
          'data',
          'content',
          'RO.examples.en.json',
        ),
        'utf8',
      ),
    ) as { gaps?: PublishedGapsExample[] }
  ).gaps ?? [];

test('every Gaps example opens on the published data as written', async ({ page }) => {
  expect(EXAMPLES.length, 'published Gaps examples').toBeGreaterThan(0);
  await page.goto('analytics?tab=gaps');
  const panel = page.locator('lx-gaps-panel');
  const cards = panel.locator('lx-gaps-gallery a.example');
  await expect(cards).toHaveCount(EXAMPLES.length);
  const links = await cards.evaluateAll((anchors) =>
    anchors.map((a) => ({
      id: (a as HTMLAnchorElement).dataset['example'] ?? '',
      search: new URL((a as HTMLAnchorElement).href).search,
    })),
  );
  expect(links.map((l) => l.id)).toEqual(EXAMPLES.map((e) => e.id));

  for (const example of EXAMPLES) {
    const search = links.find((l) => l.id === example.id)!.search;
    await page.goto(`analytics${search}`);
    const lookFor = panel.locator('.look-for');
    await expect(lookFor, example.id).toContainText(example.title);
    await expect(lookFor).toContainText('What to look for');
    await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
    expect(param(page, 'gapind'), example.id).toBe(
      `${example.indicator.datasetId}/${example.indicator.indicatorId}`,
    );
    expect(param(page, 'gaplevel'), example.id).toBe(example.level);
    expect(param(page, 'gapcatch'), example.id).toBe(example.catchUp ? '1' : null);
    if (example.change) {
      expect(param(page, 'gapchange'), example.id).toBe(example.change);
    }
    await expect(panel.locator('.gaps-table tbody tr').first()).toBeVisible();
    await expect(panel.locator(`a.example[data-example="${example.id}"]`)).toHaveAttribute(
      'aria-current',
      'true',
    );
    if (example.catchUp) {
      await expect(
        panel.getByRole('button', { name: 'Did the places behind catch up?' }),
      ).toHaveAttribute('aria-expanded', 'true');
      await expect(panel.locator('.catch .chip').first()).toBeVisible();
    }
  }
  await audit(page);
});

test('an example opens from the keyboard and the gallery passes axe', async ({ page }) => {
  const example = EXAMPLES[0];
  await page.goto('analytics?tab=gaps');
  const panel = page.locator('lx-gaps-panel');
  const card = panel.locator(`a.example[data-example="${example.id}"]`);
  await expect(card).toBeVisible();
  await expect(card).not.toHaveAttribute('aria-current', 'true');
  await audit(page);
  await card.focus();
  await page.keyboard.press('Enter');
  await expect
    .poll(() => param(page, 'gapind'))
    .toBe(`${example.indicator.datasetId}/${example.indicator.indicatorId}`);
  await expect(panel.locator('.look-for')).toContainText(example.title);
  // The choice closes the list; its summary has the focus, opens it again and marks the example. Escape closes it too.
  const summary = panel.locator('lx-gaps-gallery summary');
  await expect(card).toBeHidden();
  await expect(summary).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await audit(page);
});

test('the theme chips filter the examples from the keyboard, write gtheme and pass axe', async ({
  page,
}) => {
  await page.goto('analytics?tab=gaps');
  const panel = page.locator('lx-gaps-panel');
  const chips = panel.locator('lx-gaps-gallery .theme-chip[data-theme]');
  await expect(panel.locator('lx-gaps-gallery a.example').first()).toBeVisible();
  test.skip((await chips.count()) < 2, 'the published examples have one theme only');
  const chip = chips.first();
  const theme = (await chip.getAttribute('data-theme')) ?? '';
  const total = await panel.locator('lx-gaps-gallery a.example').count();
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => param(page, 'gtheme')).toBe(theme);
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  expect(await panel.locator('lx-gaps-gallery a.example').count()).toBeLessThan(total);
  await audit(page);
  // A link with the filter selects it; an unknown theme is ignored (every example shows).
  await page.goto(`analytics?tab=gaps&gtheme=${theme}`);
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await page.goto('analytics?tab=gaps&gtheme=no-such-theme');
  await expect(panel.locator('lx-gaps-gallery a.example')).toHaveCount(total);
});
