import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, published, test } from './fixtures';

// Share (UX wave 7, ADR-0080 idea 8): the place header's "Share" dialog (a card image drawn in the browser, its PNG,
// the link, the embed code) and the page that code frames, `/embed/chart`. Skips itself without place files.
// Written in wave 7 and type-checked only: not run in that wave.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const county = () => published.entity('nuts3', 'Cluj');

test.beforeEach(() => {
  test.skip(!existsSync(join(DATA_DIR, 'places')), 'No place files are published');
});

test('the dialog opens, traps and returns focus, draws a card, downloads it and passes axe', async ({
  page,
}) => {
  const place = county();
  await page.goto(`places/${place.id}`);
  const button = page.getByRole('button', { name: 'Share', exact: true });
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Share this place' });
  await expect(dialog).toBeVisible();
  const card = dialog.locator('canvas');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('width', '1200');
  await expect(card).toHaveAttribute('height', '630');
  // The card in words: the place's name and a value with its period and source.
  await expect(card).toHaveAttribute('aria-label', new RegExp(place.name));

  // Focus stays inside while tabbing around.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }

  await audit(page);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download PNG' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`${place.id}-card.png`);
  const path = await download.path();
  const png = readFileSync(path);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  // 1200 × 630, read from the IHDR chunk.
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});

test('the embed code frames /embed/chart, which shows the series with credits and passes axe', async ({
  page,
}) => {
  const place = county();
  await page.goto(`places/${place.id}`);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const code = await page.getByLabel('HTML code').inputValue();
  const src = /src="([^"]+)"/.exec(code)?.[1].replace(/&amp;/g, '&');
  expect(src).toBeTruthy();
  expect(new URL(src!).pathname).toMatch(/\/embed\/chart$/);
  expect(code).toContain('title="');

  await page.goto(src!);
  await expect(page.locator('lx-shell')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.locator('h1')).toContainText(place.name);
  await expect(page.locator('lx-line-chart')).toBeVisible();
  await expect(page.locator('lx-source-attribution')).not.toBeEmpty();
  await expect(page.locator('lx-data-disclaimer')).toContainText('Not affiliated');
  const link = page.locator('a.view-link');
  await expect(link).toHaveAttribute('target', '_blank');
  expect(new URL((await link.getAttribute('href'))!).pathname).toContain(`/places/${place.id}`);
  await audit(page);
});

test('an address without its parameters says so in plain words', async ({ page }) => {
  await page.goto('embed/chart?place=nowhere&dataset=none&indicator=none');
  await expect(page.getByRole('alert')).toContainText('There is no such place');
  await page.goto('embed/chart');
  await expect(page.getByRole('alert')).toContainText('needs a place, a dataset and an indicator');
});
