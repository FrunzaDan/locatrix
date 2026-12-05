import type { Page } from '@playwright/test';
import { expect, param, test } from './fixtures';

// The correlation tab's examples gallery (analytics wave): search, theme chips, stepping through the cases with the
// buttons and the keys, the case's box sliding, the chart kept while the next case loads (its dots then move), and the
// places furthest above and below the trend. Texts come from the build's templates, values from the published data.

async function openGallery(page: Page): Promise<void> {
  await page.goto('analytics?tab=correlation');
  const panel = page.locator('lx-correlation-panel');
  await panel.getByText('Example questions').click();
  await expect(panel.locator('a.example').first()).toBeVisible();
}

/**
 * Clicks the element and returns the milliseconds until `done` holds, checked on every animation frame in the page
 * (so the time is that of the first frame that shows the result).
 */
async function clickToFrame(
  page: Page,
  clickSelector: string,
  doneScript: string,
): Promise<number> {
  return page.evaluate(
    ([selector, done]) =>
      new Promise<number>((resolve, reject) => {
        const target = document.querySelector<HTMLElement>(selector);
        if (!target) {
          reject(new Error(`no ${selector}`));
          return;
        }
        const check = new Function(`return (${done});`) as () => boolean;
        const start = performance.now();
        target.click();
        const tick = () => {
          if (check()) {
            resolve(performance.now() - start);
          } else if (performance.now() - start > 10_000) {
            reject(new Error(`not done: ${done}`));
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      }),
    [clickSelector, doneScript] as const,
  );
}

test('searches the examples as you type, with marks, a live count, Escape and an empty state', async ({
  page,
}) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  const cards = panel.locator('a.example');
  const total = await cards.count();
  const count = panel.locator('.gallery-status [aria-live]');
  await expect(count).toHaveText(`${total} examples`);
  // Every theme chip counts its examples; "All" is pressed and counts them all.
  await expect(panel.locator('.theme-chip[aria-pressed="true"]')).toHaveText(`All ${total}`);

  const word = ((await cards.first().locator('.example-title').textContent()) ?? '')
    .trim()
    .split(/\s+/)
    .find((w) => w.length >= 5)!;
  const search = panel.getByRole('searchbox', { name: 'Search the examples' });
  await search.fill(word.toLowerCase());
  const found = await cards.count();
  expect(found).toBeGreaterThan(0);
  expect(found).toBeLessThanOrEqual(total);
  await expect(cards.first().locator('mark').first()).toBeVisible();
  await expect(count).toHaveText(found === 1 ? '1 example' : `${found} examples`);

  await search.press('Escape');
  await expect(search).toHaveValue('');
  await expect(cards).toHaveCount(total);

  await search.fill('zzqqxx');
  await expect(cards).toHaveCount(0);
  await expect(panel.locator('.no-match')).toContainText('No example matches “zzqqxx”.');
  await panel.getByRole('button', { name: 'Clear search' }).last().click();
  await expect(cards).toHaveCount(total);
  await expect(search).toBeFocused();

  // A theme chip filters the cards and is pressed; pressing it again shows all.
  const chip = panel.locator('.theme-chip').nth(1);
  const label = ((await chip.textContent()) ?? '').trim();
  const n = Number(label.split(/\s+/).at(-1));
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(n);
  await chip.click();
  await expect(cards).toHaveCount(total);
});

test('steps through the cases: Previous and Next, the position said, ↑/↓ on a card, the case box sliding', async ({
  page,
}) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  const cards = panel.locator('a.example');
  const total = await cards.count();
  const titles = (await cards.locator('.example-title').allTextContents()).map((t) => t.trim());
  const position = panel.locator('.stepper .position');

  // The card, the position and the case's title answer in the first frames after the click, before the data loads.
  const ms = await clickToFrame(
    page,
    'lx-correlation-panel .stepper button.step:nth-of-type(2)',
    `document.querySelector('lx-correlation-panel .stepper .position')?.textContent?.includes('Example 1 of') && document.querySelector('lx-correlation-panel a.example[aria-current="true"]') !== null && document.querySelector('lx-correlation-panel .look-for:not(.case-leave) h3')?.textContent?.includes(${JSON.stringify(titles[0])})`,
  );
  test.info().annotations.push({ type: 'next-to-case-ms', description: ms.toFixed(0) });
  expect(ms).toBeLessThan(500);
  await expect(position).toHaveText(`Example 1 of ${total}`);
  await expect(panel.locator('.look-for:not(.case-leave) h3')).toHaveText(`Example: ${titles[0]}`);
  expect(param(page, 'tab')).toBe('correlation');

  await panel.getByRole('button', { name: 'Next example' }).click();
  await expect(position).toHaveText(`Example 2 of ${total}`);
  await expect(panel.locator('.look-for:not(.case-leave) h3')).toHaveText(`Example: ${titles[1]}`);
  await expect(cards.nth(1)).toHaveAttribute('aria-current', 'true');

  await panel.getByRole('button', { name: 'Previous example' }).click();
  await expect(position).toHaveText(`Example 1 of ${total}`);

  // ↓ on the active card opens the next example and moves the focus with it.
  await cards.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(cards.nth(1)).toBeFocused();
  await expect(cards.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(position).toHaveText(`Example 2 of ${total}`);
  await page.keyboard.press('ArrowUp');
  await expect(cards.first()).toBeFocused();
  await expect(position).toHaveText(`Example 1 of ${total}`);

  // Surprise me opens another example of the list.
  await panel.getByRole('button', { name: 'Surprise me' }).click();
  await expect(position).not.toHaveText(`Example 1 of ${total}`);
  await expect(position).toHaveText(new RegExp(`^Example \\d+ of ${total}$`));
});

test('keeps the chart while the next case loads, then moves the dots (none under reduced motion)', async ({
  page,
}) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  const next = panel.getByRole('button', { name: 'Next example' });
  // A step: the click, then the link applied (after the paint), then the new case's numbers shown.
  const step = async () => {
    const before = page.url();
    await next.click();
    await expect.poll(() => page.url()).not.toBe(before);
    await expect(panel.locator('.result:not(.busy) .stat').first()).toBeVisible();
  };
  await step();
  const chart = panel.locator('lx-scatter-chart canvas').first();
  await expect(chart).toBeVisible();
  // The same chart element survives the step: it is not re-created, so ECharts can move each place's dot.
  await panel.locator('lx-scatter-chart').evaluate((el) => {
    (el as HTMLElement).dataset['kept'] = 'yes';
  });
  await step();
  await expect(panel.locator('lx-scatter-chart')).toHaveAttribute('data-kept', 'yes');
  // Mid-move the canvas differs from where the dots come to rest.
  const box = panel.locator('lx-scatter-chart');
  await page.waitForTimeout(1_200);
  await step();
  const during = await box.screenshot();
  await page.waitForTimeout(1_500);
  const after = await box.screenshot();
  expect(during.equals(after), 'the dots move after a step').toBe(false);

  // Under reduced motion the chart jumps to the new case at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(panel.locator('lx-scatter-chart canvas').first()).toBeVisible();
  await page.waitForTimeout(500);
  await step();
  await page.waitForTimeout(150);
  const still = await box.screenshot();
  await page.waitForTimeout(1_200);
  expect(still.equals(await box.screenshot()), 'no motion under reduced motion').toBe(true);
});

test('names the places furthest above and below the trend, each linked to its page', async ({
  page,
}) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  const cards = panel.locator('a.example');
  // The first example without badges: no sensitive data, no two-source line.
  const plain = cards.filter({ hasNot: page.locator('.badge') }).first();
  const title = ((await plain.locator('.example-title').textContent()) ?? '').trim();
  const before = page.url();
  await plain.click();
  // The link is applied after the paint: until then the previous view's places are still shown.
  await expect.poll(() => page.url()).not.toBe(before);
  // The case shows at once; the places come with its data (the previous view's are gone while it loads).
  await expect(panel.locator('.look-for:not(.case-leave) h3')).toHaveText(`Example: ${title}`);
  await expect(panel.locator('.result:not(.busy) .stat').first()).toBeVisible();
  const extremes = panel.locator('.extremes');
  await expect(extremes).toBeVisible();
  await expect(extremes.locator('h4').first()).toHaveText(/Furthest (above|below) the trend/);
  const link = extremes.locator('ol li a').first();
  const name = ((await link.textContent()) ?? '').trim();
  expect(name.length).toBeGreaterThan(0);
  // Each place shows its published values on both axes.
  await expect(extremes.locator('ol li').first()).toContainText(/X .+ · Y .+/);
  await link.click();
  await expect(page).toHaveURL(/\/places\//);
  await expect(page.locator('h1')).toContainText(name);
});

test('a picked example shows its case at once (time from the click to its box)', async ({
  page,
}) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  const cards = panel.locator('a.example');
  const samples: number[] = [];
  for (const i of [1, 2, 3]) {
    // Measured on a page at rest (the previous case drawn), as a user clicks.
    await page.waitForTimeout(1_000);
    const title = ((await cards.nth(i).locator('.example-title').textContent()) ?? '').trim();
    samples.push(
      await clickToFrame(
        page,
        `lx-correlation-panel li:nth-child(${i + 1}) a.example`,
        `document.querySelector('lx-correlation-panel .look-for:not(.case-leave) h3')?.textContent?.includes(${JSON.stringify(title)}) === true`,
      ),
    );
    await expect(panel.locator('.stat').first()).toBeVisible();
  }
  test.info().annotations.push({
    type: 'card-to-case-ms',
    description: samples.map((s) => s.toFixed(0)).join(', '),
  });
  console.log(`card-to-case-ms: ${samples.map((s) => s.toFixed(0)).join(', ')}`);
  expect(Math.max(...samples)).toBeLessThan(500);
});
