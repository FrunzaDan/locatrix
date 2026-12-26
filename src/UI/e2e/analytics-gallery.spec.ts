import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, param, test } from './fixtures';

// The correlation tab's examples gallery (analytics wave): search, theme chips, stepping through the cases with the
// buttons and the keys, the case's box sliding, the chart kept while the next case loads (its dots then move), and the
// places furthest above and below the trend. Texts come from the build's templates, values from the published data.

async function openGallery(page: Page): Promise<void> {
  await page.goto('analytics?tab=correlation');
  await pressGallery(page);
}

/** Opens the closed list: choosing an example closes it. */
async function pressGallery(page: Page): Promise<void> {
  const panel = page.locator('lx-correlation-panel');
  await expect(panel.locator('details.examples')).not.toHaveAttribute('open');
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
  // The same ECharts chart survives the steps: not re-created, so ECharts moves each place's dot to its new position
  // (the move's settings, MOVE_MS and the dot limit, are checked in scatter-chart.component.spec.ts). Checked by the
  // chart's instance id, not by pictures of the move: under the software renderer a frame of thousands of dots takes
  // hundreds of milliseconds, so a screenshot "during" the 700 ms move often came after it (6 of 7 runs failed).
  const instance = () =>
    panel
      .locator('lx-scatter-chart [_echarts_instance_]')
      .first()
      .getAttribute('_echarts_instance_');
  const id = await instance();
  expect(id).toBeTruthy();
  await step();
  await step();
  expect(await instance(), 'the same chart moves the dots after a step').toBe(id);
  const box = panel.locator('lx-scatter-chart');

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
    if (i > 1) {
      await pressGallery(page);
    }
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

/** The fold's row transition as the page saw it: its start and end, with the body's height and the element's state. */
interface FoldTransition {
  readonly type: string;
  /** Seconds the transition had run (the end's is its whole length). */
  readonly elapsed: number;
  readonly height: number;
  readonly open: boolean;
}

/**
 * Presses the examples' summary (or, with `none`, only watches) and returns, for every animation frame of the next
 * 700 ms (longer while a fold runs), the height of the gallery's folding body (−1 once it is gone) and whether the `<details>` is open, and the
 * start and end of the body's grid-row transition (events, so a slow frame on a busy machine cannot hide them).
 */
async function foldFrames(
  page: Page,
  press: 'click' | 'none' = 'click',
): Promise<{ heights: number[]; open: boolean[]; transitions: FoldTransition[] }> {
  return page.evaluate(
    (how) =>
      new Promise<{ heights: number[]; open: boolean[]; transitions: FoldTransition[] }>(
        (resolve) => {
          const details = document.querySelector<HTMLDetailsElement>(
            'lx-correlation-panel details.examples',
          )!;
          const heights: number[] = [];
          const open: boolean[] = [];
          const transitions: FoldTransition[] = [];
          const seen = (event: Event) => {
            const e = event as TransitionEvent;
            const target = e.target as HTMLElement;
            if (target.classList.contains('fold') && e.propertyName === 'grid-template-rows') {
              transitions.push({
                type: e.type,
                elapsed: e.elapsedTime,
                height: target.getBoundingClientRect().height,
                open: details.open,
              });
            }
          };
          // Capture: the body's own handler removes it at the end.
          details.addEventListener('transitionstart', seen, true);
          details.addEventListener('transitionend', seen, true);
          const start = performance.now();
          if (how === 'click') {
            details.querySelector<HTMLElement>('summary')!.click();
          }
          const tick = () => {
            const fold = details.querySelector('.fold');
            heights.push(fold ? fold.getBoundingClientRect().height : -1);
            open.push(details.open);
            const elapsed = performance.now() - start;
            const starts = transitions.filter((t) => t.type === 'transitionstart').length;
            const ends = transitions.filter((t) => t.type === 'transitionend').length;
            // At least 700 ms, and on a busy page until a fold that started has ended (at most 3 s).
            if (elapsed < 700 || (starts > ends && elapsed < 3_000)) {
              requestAnimationFrame(tick);
            } else {
              details.removeEventListener('transitionstart', seen, true);
              details.removeEventListener('transitionend', seen, true);
              resolve({ heights, open, transitions });
            }
          };
          requestAnimationFrame(tick);
        },
      ),
    press,
  );
}

for (const tab of ['correlation', 'correlation3d'] as const) {
  test(`the examples unfold down and fold up smoothly, the chevron turning with them (${tab})`, async ({
    page,
  }) => {
    await page.goto(`analytics?tab=${tab}`);
    const panel = page.locator('lx-correlation-panel');
    const details = panel.locator('details.examples');
    // On a settled page: the chart drawn.
    await expect(panel.locator('.chart-block canvas').first()).toBeVisible();
    await expect(details).not.toHaveAttribute('open');
    const chevron = details.locator('summary .chevron');

    // Open: the body grows from nothing to its full height over a few frames (no jump to full height).
    const opening = await foldFrames(page);
    const full = opening.heights.at(-1)!;
    expect(full).toBeGreaterThan(100);
    // The row grew over the fold's time (240 ms), from a start well below the full height.
    const grew = opening.transitions.find((t) => t.type === 'transitionstart');
    expect(grew, 'the unfold ran').toBeDefined();
    expect(grew!.height).toBeLessThan(full * 0.5);
    const grown = opening.transitions.find((t) => t.type === 'transitionend');
    expect(grown?.elapsed ?? 0).toBeGreaterThan(0.2);
    await expect(panel.locator('a.example').first()).toBeVisible();
    await expect(details).toHaveAttribute('open');
    // The chevron points up while open: rotate(180deg) is matrix(-1, 0, 0, -1, 0, 0).
    await expect
      .poll(() => chevron.evaluate((c) => getComputedStyle(c).transform))
      .toMatch(/^matrix\(-1, 0, 0, -1/);

    // Close: the body stays drawn and shrinks while the <details> stays open, then goes and the <details> closes.
    const closing = await foldFrames(page);
    const shrank = closing.transitions.find((t) => t.type === 'transitionstart');
    expect(shrank, 'the fold ran').toBeDefined();
    expect(shrank!.height, 'the body is kept when the fold starts').toBeGreaterThan(full * 0.5);
    expect(shrank!.open).toBe(true);
    const shrunk = closing.transitions.find((t) => t.type === 'transitionend');
    expect(shrunk?.elapsed ?? 0, 'the body folded over its time').toBeGreaterThan(0.2);
    expect(shrunk!.open, 'the <details> is open until the fold ends').toBe(true);
    // Then the body goes and the <details> closes (in the render after the fold's end).
    await expect(panel.locator('details.examples .fold')).toHaveCount(0);
    await expect(details).not.toHaveAttribute('open');
    await expect(panel.locator('a.example')).toHaveCount(0);
    await expect
      .poll(() => chevron.evaluate((c) => getComputedStyle(c).transform))
      .toMatch(/^(none|matrix\(1, 0, 0, 1)/);

    // Keyboard: Enter on the summary opens it, Space closes it (the fold is the same).
    await details.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(panel.locator('details.examples .fold.unfolded')).toHaveCount(1);
    await expect(details).toHaveAttribute('open');
    await page.keyboard.press('Space');
    await expect(panel.locator('details.examples .fold')).toHaveCount(0);
    await expect(details).not.toHaveAttribute('open');
    await expect(details.locator('summary')).toBeFocused();
  });
}

test('the examples open and close at once under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('analytics?tab=correlation');
  await expect(page.locator('lx-correlation-panel details.examples')).toBeVisible();
  const opening = await foldFrames(page);
  const full = opening.heights.at(-1)!;
  expect(full).toBeGreaterThan(100);
  // From the first frame drawn with the body, it is at its full height.
  expect(opening.heights.filter((h) => h >= 0)[0]).toBeCloseTo(full, 0);
  const closing = await foldFrames(page);
  // Gone within two frames.
  expect(closing.heights.slice(2).every((h) => h === -1)).toBe(true);
});

test('switching between 2D and 3D keeps the examples open, without unfolding again', async ({
  page,
}) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  await page.getByRole('tab', { name: /Correlation \(3D\)/ }).click();
  await expect(page.getByRole('tab', { name: /Correlation \(3D\)/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Drawn open at once: the body is at its full height from its first frame.
  const frames = await foldFrames(page, 'none');
  const drawn = frames.heights.filter((h) => h >= 0);
  expect(drawn.length).toBeGreaterThan(0);
  expect(drawn[0]).toBeCloseTo(drawn.at(-1)!, 0);
  await expect(panel.locator('details.examples')).toHaveAttribute('open');
  await expect(panel.locator('details.examples .fold.instant')).toHaveCount(1);
  await expect(panel.locator('a.example').first()).toBeVisible();
  // And back: still open.
  await page.getByRole('tab', { name: /Correlation \(2D\)/ }).click();
  await expect(panel.locator('a.example').first()).toBeVisible();
  await expect(panel.locator('details.examples')).toHaveAttribute('open');
});

test('works as a dropdown: a choice or Escape closes it, the focus on its summary in view', async ({
  page,
}) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  const details = panel.locator('details.examples');
  const summary = details.locator('summary');
  const card = panel.locator('a.example').nth(4);
  const title = ((await card.locator('.example-title').textContent()) ?? '').trim();
  await card.focus();
  // Read down the list: the summary is above the window.
  await card.evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await page.keyboard.press('Enter');
  await expect(details).not.toHaveAttribute('open');
  await expect(summary).toBeFocused();
  await expect(summary).toBeInViewport();
  await expect(panel.locator('.chosen')).toHaveText(title);
  await expect(panel.locator('.look-for:not(.case-leave) h3')).toHaveText(`Example: ${title}`);

  await pressGallery(page);
  await panel.getByRole('searchbox', { name: 'Search the examples' }).press('Escape');
  await expect(details).not.toHaveAttribute('open');
  await expect(summary).toBeFocused();
});

test('theme chips, cards and the case carry icons next to their words; stats are chips', async ({
  page,
}) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  const chips = panel.locator('.theme-chip');
  const n = await chips.count();
  // Every theme chip but "All" has its icon, hidden from screen readers (the words name it).
  for (let i = 1; i < n; i++) {
    await expect(chips.nth(i).locator('lx-icon')).toHaveAttribute('aria-hidden', 'true');
  }
  const card = panel.locator('a.example').first();
  await expect(card.locator('.example-theme lx-icon')).toHaveCount(1);
  expect(await card.locator('.axis lx-icon').count()).toBeGreaterThanOrEqual(2);
  await card.click();
  await expect(panel.locator('.look-for:not(.case-leave) h3 lx-icon')).toHaveCount(1);
  await expect(panel.locator('.result:not(.busy) .stat').first()).toBeVisible();
  // Each stat chip: an icon and its words; Pearson r with its place on the scale from −1 to +1.
  // Wait (retrying) for the case's own chips: the previous case may still show, or "Loading", for a moment.
  const stats = panel.locator('.result:not(.busy) .stat-chips .stat');
  await expect(stats.nth(1)).toBeVisible();
  await expect(stats.first().locator('.label lx-icon')).toHaveAttribute('aria-hidden', 'true');
  await expect(stats.first().locator('.coefficient-scale')).toHaveAttribute('aria-hidden', 'true');
  const r = Number((await stats.first().locator('.value').textContent())?.replace('−', '-'));
  const dot = await stats
    .first()
    .locator('.scale-dot')
    .evaluate((d) => Number(getComputedStyle(d).getPropertyValue('--at')));
  expect(dot).toBeCloseTo((r + 1) * 50, 0);
});

test('the 3D chart turns a quarter on first draw and stops on a press', async ({ page }) => {
  await page.goto('analytics?tab=correlation3d');
  const chart = page.locator('lx-correlation-panel lx-scatter3d-chart');
  await expect(chart.locator('canvas').first()).toBeVisible();
  const box = chart.locator('.chart');
  await page.waitForTimeout(800);
  const a = await box.screenshot();
  await page.waitForTimeout(400);
  expect(a.equals(await box.screenshot()), 'the chart turns').toBe(false);
  // A press stops it where it is.
  const bounds = (await box.boundingBox())!;
  await page.mouse.move(bounds.x + 8, bounds.y + 8);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(bounds.x + 2, bounds.y + bounds.height - 2);
  await page.waitForTimeout(600);
  const still = await box.screenshot();
  await page.waitForTimeout(600);
  expect(still.equals(await box.screenshot()), 'stopped after a press').toBe(true);
});

test('the open examples, the case and the stat chips pass axe on both tabs', async ({ page }) => {
  await openGallery(page);
  const panel = page.locator('lx-correlation-panel');
  await panel.locator('a.example').first().click();
  await expect(panel.locator('.result:not(.busy) .stat').first()).toBeVisible();
  // The places far from the line come with the case's data, their rows fading in one after another: audit the
  // settled page (axe judges contrast mid-fade otherwise).
  await expect(panel.locator('.extremes li').first()).toBeVisible();
  await pressGallery(page);
  await page.waitForTimeout(800);
  await audit(page);
  await page.getByRole('tab', { name: /Correlation \(3D\)/ }).click();
  await expect(panel.locator('a.example').first()).toBeVisible();
  await expect(panel.locator('.stat').first()).toBeVisible();
  await page.waitForTimeout(800);
  await audit(page);
});
