import { audit } from './axe';
import { expect, published, test } from './fixtures';

// A value's status flag ("small group", "provisional") leads to what it means, on its dataset's page (ADR-0122).

const EXAM = { dataset: 'ro-national-evaluation', indicator: 'en_share_average_5' };
const village = () => published.entity('lau', 'Biertan').id;

test('a flag beside a value opens its explanation, and Back returns to the value', async ({
  page,
}) => {
  await page.goto(`places/${village()}#value-${EXAM.dataset}/${EXAM.indicator}`);
  const row = page.locator(`[id="value-${EXAM.dataset}/${EXAM.indicator}"]`);
  await expect(row).toBeInViewport({ timeout: 20_000 });
  const flag = row.getByTestId('value-flag-link').first();
  await expect(flag).toHaveAccessibleName(/^Source flag: small group/);
  await flag.click();
  await expect(page).toHaveURL(
    new RegExp(`/datasets/${EXAM.dataset}\\?tab=details#flag-small_group$`),
  );
  const meaning = page.locator('[id="flag-small_group"]');
  await expect(meaning).toBeInViewport({ timeout: 20_000 });
  await expect(meaning).toContainText('has no rank');
  await audit(page);
  await page.goBack();
  await expect(row).toBeInViewport({ timeout: 20_000 });
});

test('the details of a value say what its flag means, and close when the flag is followed', async ({
  page,
}) => {
  await page.goto(`places/${village()}#value-${EXAM.dataset}/${EXAM.indicator}`);
  const row = page.locator(`[id="value-${EXAM.dataset}/${EXAM.indicator}"]`);
  await row.getByTestId('value-details').first().click({ timeout: 20_000 });
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('value-details-flag-means')).toContainText('has no rank');
  await dialog.getByTestId('value-flag-link').first().click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[id="flag-small_group"]')).toBeInViewport({ timeout: 20_000 });
});

test('a flag in a table leads to its explanation from the keyboard', async ({ page }) => {
  await page.goto('explore?dataset=ro-gdp-nuts3&indicator=gdp_per_inhabitant&level=nuts3');
  const flag = page.locator('lx-geo-value-table').getByTestId('value-flag-link').first();
  await flag.focus({ timeout: 20_000 });
  const code = decodeURIComponent((await flag.getAttribute('href'))!.split('#')[1]);
  await page.keyboard.press('Enter');
  await expect(page.locator(`[id="${code}"]`)).toBeInViewport({ timeout: 20_000 });
});
