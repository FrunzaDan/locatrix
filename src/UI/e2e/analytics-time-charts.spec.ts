import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, param, test } from './fixtures';

// The Over time tab's ready-made charts (the content's `over-time` view, ADR-0104). Every one must open on the published
// data, for the places it names or the whole country, without a link notice, with its values drawn and its card marked.

interface Figure {
  id: string;
  refs: { datasetId: string; indicatorId: string }[];
  /** The places it opens with (ADR-0145); absent: the country. */
  places?: string[];
  others?: boolean;
}

const CONTENT = JSON.parse(
  readFileSync(
    join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'content', 'RO.json'),
    'utf8',
  ),
) as { views: { id: string; figures: Figure[] }[] };
const FIGURES = CONTENT.views.find((v) => v.id === 'over-time')?.figures ?? [];

test('lists every published chart, closed at first', async ({ page }) => {
  await page.goto('analytics?tab=compare');
  const list = page.locator('lx-time-charts');
  await expect(list.locator('.summary-count')).toHaveText(String(FIGURES.length));
  await expect(list.locator('a.example')).toHaveCount(0);
  await list.locator('summary').click();
  await expect(list.locator('a.example')).toHaveCount(FIGURES.length);
  await expect(list.locator('.note').first()).toContainText('not why');
  await audit(page);
});

for (const figure of FIGURES) {
  test(`opens ${figure.id} for ${figure.places?.join(', ') ?? 'the whole country'}`, async ({
    page,
  }) => {
    await page.goto('analytics?tab=compare');
    const list = page.locator('lx-time-charts');
    await list.locator('summary').click();
    await list.locator(`a.example[data-example="${figure.id}"]`).click();
    const key = `${figure.refs[0].datasetId}/${figure.refs[0].indicatorId}`;
    await expect.poll(() => param(page, 'indicator')).toBe(key);
    expect(param(page, 'places')).toBe(figure.places?.join(',') ?? 'RO');
    expect(param(page, 'others')).toBe(figure.others ? '1' : null);
    await expect(list.locator('details')).not.toHaveAttribute('open', '');
    await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
    const panel = page.locator('lx-compare-panel');
    await expect(panel.locator('lx-line-chart canvas, lx-line-chart svg').first()).toBeVisible();
    await expect(panel.locator('table').first()).toBeVisible();
    if (!figure.places) {
      // Years on both sides of 2007: the table lists the period of joining or the one before.
      await expect(panel.locator('table').first()).toContainText('2007');
    }
    if (figure.others) {
      await expect(panel.getByRole('checkbox', { name: /others behind/i })).toBeChecked();
    }
    await list.locator('summary').click();
    await expect(list.locator('a.example[aria-current="true"]')).toHaveAttribute(
      'data-example',
      figure.id,
    );
  });
}
