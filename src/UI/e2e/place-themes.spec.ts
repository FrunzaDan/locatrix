import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// "Understand this place" on the place Overview (ADR-0100): themes of the country's content, each a chain of questions
// answered with the place's published values. The theme picked is in the address. Skips itself without the file.

const KNOWLEDGE = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'knowledge');
const county = () => published.entity('nuts3', 'Cluj');

test.beforeEach(() => {
  test.skip(!existsSync(KNOWLEDGE), 'No knowledge file is published');
});

test('every theme answers its questions, the address names it and a reload opens it; axe passes', async ({
  page,
}) => {
  await page.goto(`places/${county().id}`);
  const section = page.getByTestId('place-themes');
  await expect(section).toBeVisible();
  const themes = section.getByRole('group', { name: 'Theme' }).getByRole('button');
  const count = await themes.count();
  expect(count).toBeGreaterThan(1);
  await expect(themes.first()).toHaveAttribute('aria-pressed', 'true');

  const seen = new Set<string>();
  for (let i = count - 1; i >= 0; i--) {
    await themes.nth(i).click();
    await expect(themes.nth(i)).toHaveAttribute('aria-pressed', 'true');
    seen.add(param(page, 'topic') ?? '');
    // A county has a value for every step of every theme.
    const steps = section.getByTestId('place-theme-step');
    expect(await steps.count()).toBeGreaterThan(3);
    await expect(section.locator('.none')).toHaveCount(0);
  }
  expect(seen.size).toBe(count);

  await themes.last().click();
  await expect(themes.last()).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(themes.last()).toHaveAttribute('aria-pressed', 'true');
  await audit(page);
});

test('a value’s connected data is one click away, from the theme and from the top of its details', async ({
  page,
}) => {
  await page.goto(`places/${county().id}`);
  const offer = page.getByTestId('place-themes').getByTestId('value-details-connected').first();
  await offer.click();
  const dialog = page.getByRole('dialog');
  const heading = dialog.getByRole('heading', { name: 'Connected data' });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport();
  await audit(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(offer).toBeFocused();

  await page.getByTestId('place-themes').getByTestId('value-details').first().click();
  const jump = dialog.getByTestId('value-details-to-connected');
  await expect(jump).toHaveText(/Connected data: \d+/);
  // On a tall screen the heading may already show near the bottom: the button brings it up.
  const top = async () => (await heading.boundingBox())?.y ?? 0;
  const before = await top();
  await jump.click();
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect.poll(top).toBeLessThan(before);
});
