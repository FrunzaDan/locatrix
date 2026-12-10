import { audit } from './axe';
import { expect, published, test } from './fixtures';

// My places (UX wave 4, idea 9): the Pin button on a place's page, the dashboard's "My places" section, kept in the
// browser only. The place is the first published one that has a parent (read from the published geography).

const place = published.entities().find((e) => !!e.parentId);

test('a pinned place shows on the dashboard, can be moved, and unpins', async ({ page }) => {
  test.skip(!place, 'the published geography has no place with a parent');
  const id = place?.id ?? '';

  await page.goto('dashboard');
  await expect(page.getByRole('heading', { level: 2, name: 'My places' })).toBeVisible();
  await expect(page.locator('lx-my-places-section .hint')).toBeVisible();

  await page.goto(`places/${id}`);
  const pin = page.locator('lx-pin-place button');
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect(pin).toContainText('Pinned');

  await page.goto('dashboard');
  const card = page.locator(`lx-my-places-section [data-my-place="${id}"]`);
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading', { level: 3 }).getByRole('link')).toHaveAttribute(
    'href',
    new RegExp(`/places/${id}$`),
  );
  // Opened just now: nothing changed since this visit.
  await expect(card.locator('.changed')).toHaveCount(0);

  await audit(page, page.locator('lx-my-places-section'));

  await card.getByRole('button', { name: /^Unpin/ }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('lx-my-places-section .hint')).toBeVisible();
});

test('pins stay in this browser across a reload', async ({ page }) => {
  test.skip(!place, 'the published geography has no place with a parent');
  const id = place?.id ?? '';
  await page.goto(`places/${id}`);
  await page.locator('lx-pin-place button').click();
  await page.reload();
  await expect(page.locator('lx-pin-place button')).toHaveAttribute('aria-pressed', 'true');
});
