import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, published, test } from './fixtures';

// Story links (ADR-0112): a story made in the layer panel opens from its link in a browser without the draft, goes on
// view by view, and never touches the draft of whoever opens it.

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const panel = (page: Page) => page.getByTestId('stories');
const banner = (page: Page) => page.getByTestId('story-banner');
const storyLink = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function addView(page: Page, caption: string): Promise<void> {
  await panel(page).getByTestId('story-add').click();
  await expect(panel(page).getByRole('textbox').last()).toBeFocused();
  await page.keyboard.type(caption);
}

test('a story goes from the panel to another reader by its link', async ({ page }) => {
  const dataset = published.catalog().datasets.find((d) => d.geoLevels.includes('nuts3'))!;
  const layer = `${dataset.id}/${dataset.indicators[0].id}`;
  await page.goto('gods-eye?layer=none');
  await mapReady(page);
  await addView(page, 'Start <b>here</b>');
  await page.goto(`gods-eye?layer=${layer}`);
  await mapReady(page);
  await expect.poll(() => param(page, 'period')).not.toBeNull();
  // The draft is still here after a reload.
  await expect(panel(page).getByRole('listitem')).toHaveCount(1);
  await addView(page, 'Then this');
  await audit(page);
  await expect(panel(page).getByTestId('story-copy')).toBeEnabled();
  await panel(page).getByTestId('story-copy').click();
  const link = await storyLink(page);
  expect(link).toContain('#story=');

  // Another reader: no draft in the browser.
  await page.evaluate(() => localStorage.clear());
  await page.goto('about:blank');
  await page.goto(link);
  await mapReady(page);
  await expect(banner(page)).toContainText('Story, view 1 of 2');
  // Plain text, never markup.
  await expect(banner(page).locator('q')).toHaveText('Start <b>here</b>');
  await expect(banner(page)).toContainText("not Clar's");
  await expect(panel(page).getByRole('listitem')).toHaveCount(0);
  await banner(page).getByTestId('story-next').click();
  await expect(banner(page)).toContainText('Story, view 2 of 2');
  await expect.poll(() => param(page, 'layer')).toBe(layer);
  await page.goBack();
  await expect(banner(page)).toContainText('Story, view 1 of 2');
  await banner(page).getByTestId('story-leave').click();
  await expect(banner(page)).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe('');
});

test('a damaged story link is said, and the map still opens', async ({ page }) => {
  await page.goto('gods-eye?layer=none#story=1broken');
  await mapReady(page);
  await expect(page.locator('lx-link-notice').first()).toContainText('cannot be read');
  await expect(banner(page)).toHaveCount(0);
});
