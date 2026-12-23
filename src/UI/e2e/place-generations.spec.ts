import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// "Your generation here" on a place's demographics tab (ADR-0104): the generation picked is in the address, its first and
// latest counts are said in words, small numbers are not compared. The numbers are read from the published place files.

const county = () => published.entity('nuts3', 'Cluj');

test('a generation is followed, kept in the address and read again after a reload; axe passes', async ({
  page,
}) => {
  await page.goto(`places/${county().id}?tab=demographics`);
  const view = page.getByTestId('place-generations');
  const answer = view.getByTestId('place-generations-answer');
  await expect(answer).toContainText('were registered here');
  const born = view.getByRole('combobox', { name: 'Year of birth' });
  await born.selectOption('1996-2000');
  await expect.poll(() => param(page, 'born')).toBe('1996-2000');
  await expect(answer).toHaveText(
    /^In \d{4}, [\d,]+ children aged 10 to 14 were registered here\. In \d{4}, [\d,]+ people aged \d+ to \d+ are\./,
  );
  await page.reload();
  await expect(born).toHaveValue('1996-2000');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('1996-2000');
  await audit(page);
});

test('the age chart changes its earlier year by keyboard, and the births say when the children turn 6', async ({
  page,
}) => {
  await page.goto(`places/${county().id}?tab=demographics`);
  const view = page.getByTestId('place-generations');
  await expect(view.getByTestId('place-generations-ages').getByRole('row')).toHaveCount(19);
  const years = view.getByRole('group', { name: 'Compare with' }).getByRole('button');
  const second = years.nth(1);
  const year = (await second.innerText()).trim();
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(view.getByTestId('place-generations-sums')).toContainText(`in ${year}`);

  const row = view.getByTestId('place-generations-births').getByRole('row').nth(1);
  const [birth, , turns] = (await row.innerText()).split(/\s+/).filter(Boolean);
  expect(Number(turns) - Number(birth)).toBe(6);
});

test('the Overview links to the view', async ({ page }) => {
  await page.goto(`places/${county().id}`);
  await page
    .getByTestId('place-view-links')
    .getByRole('link', { name: 'Your generation here' })
    .click();
  await expect(page.getByTestId('place-generations')).toBeVisible();
});
