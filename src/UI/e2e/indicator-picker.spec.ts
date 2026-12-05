import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, published, test } from './fixtures';

// The searchable indicator picker (`lx-indicator-select`, analytics wave S): a combobox on Explore, God's Eye and
// Analytics. Names come from the published catalog, never typed here.
const schools = published.dataset('ro-school-network');
const units = schools.indicators.find((i) => i.id === 'education_units')!;

/** The name folded as a reader might type it: lower case, no diacritics. */
const folded = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const picker = (page: Page) => page.getByRole('combobox', { name: 'Indicator', exact: true });

test('Explore: typing finds an indicator folded, Enter chooses it, the field shows it', async ({
  page,
}) => {
  await page.goto('explore');
  await mapReady(page);
  const field = picker(page);
  await expect(field).not.toHaveValue('');
  await field.click();
  await field.fill(folded(units.name));
  // The best match first, its words marked; the count is said politely.
  const first = page.getByRole('option').first();
  await expect(first).toHaveText(units.name);
  await expect(first.locator('mark').first()).toBeVisible();
  await expect(page.locator('.lx-indicator-select-status').first()).toContainText(/match/);
  await page.keyboard.press('Enter');
  await expect.poll(() => param(page, 'indicator')).toBe(units.id);
  expect(param(page, 'dataset')).toBe(schools.id);
  await expect(field).toHaveValue(units.name);

  // Focused again with nothing typed: the indicator chosen last comes first.
  await page.keyboard.press('Escape');
  await field.blur();
  await field.click();
  const recent = page.getByRole('group', { name: 'Recently used' });
  await expect(recent.getByRole('option').first()).toContainText(units.name);
  await page.keyboard.press('Escape');
});

test('Explore: no match says so, and Escape puts the chosen name back', async ({ page }) => {
  await page.goto(`explore?dataset=${schools.id}&indicator=${units.id}`);
  await mapReady(page);
  const field = picker(page);
  await expect(field).toHaveValue(units.name);
  await field.click();
  await field.fill('qqqzzz');
  await expect(
    page.getByRole('option', { name: 'No indicator matches these words' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue(units.name);
  // A dataset's title finds its indicators even when their names do not hold the words.
  await field.fill(folded(schools.title));
  await expect(page.getByRole('option', { name: units.name, exact: true })).toBeVisible();
  await audit(page);
  await page.keyboard.press('Escape');
});

test('the picker moves with the keyboard: End draws the whole list, Home, Escape', async ({
  page,
}) => {
  await page.goto(`explore?dataset=${schools.id}&indicator=${units.id}`);
  await mapReady(page);
  const field = picker(page);
  await field.focus();
  await page.keyboard.press('ArrowDown');
  await expect(field).toHaveAttribute('aria-expanded', 'true');
  const active = async () => {
    const id = await field.getAttribute('aria-activedescendant');
    return id ? ((await page.locator(`[id="${id}"]`).textContent()) ?? '').trim() : '';
  };
  const drawnFirst = await page.getByRole('option').count();
  await page.keyboard.press('End');
  const lastText = async () => ((await page.getByRole('option').last().textContent()) ?? '').trim();
  await expect.poll(async () => (await active()) === (await lastText())).toBe(true);
  expect(await page.getByRole('option').count()).toBeGreaterThanOrEqual(drawnFirst);
  await page.keyboard.press('Home');
  const firstText = ((await page.getByRole('option').first().textContent()) ?? '').trim();
  await expect.poll(active).toBe(firstText);
  await page.keyboard.press('Escape');
  await expect(field).toHaveAttribute('aria-expanded', 'false');
  await expect(field).toHaveValue(units.name);
});

interface Timed {
  name: string;
  duration: number;
}

/** Event Timing entries (≥ 16 ms: input to next paint) collected in the page since the last `take`. */
async function watchEvents(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __lxEvents: Timed[] };
    w.__lxEvents = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        w.__lxEvents.push({ name: e.name, duration: e.duration });
      }
    }).observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit);
  });
}

async function take(page: Page, names: readonly string[]): Promise<number[]> {
  const events = await page.evaluate(() => {
    const w = window as unknown as { __lxEvents: Timed[] };
    const all = w.__lxEvents;
    w.__lxEvents = [];
    return all;
  });
  return events.filter((e) => names.includes(e.name)).map((e) => e.duration);
}

const KEYS = ['keydown', 'keypress', 'input', 'keyup'];

/**
 * Main-thread time of each keystroke: from its keydown to the end of the next frame's work (a task queued in the
 * frame's animation callback runs after its style, layout and paint). Unlike Event Timing it leaves out the
 * compositor, which a loaded machine with software WebGL makes slow for every page.
 */
async function watchKeys(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __lxKeys: number[] };
    w.__lxKeys = [];
    document.addEventListener(
      'keydown',
      () => {
        const start = performance.now();
        requestAnimationFrame(() => setTimeout(() => w.__lxKeys.push(performance.now() - start)));
      },
      { capture: true },
    );
  });
}

for (const scrolls of [0, 6]) {
  test(`typing latency over every offered indicator, after ${scrolls} scrolls to the end of the list (Event Timing)`, async ({
    page,
  }) => {
    const county = published.entities().find((e) => e.level === 'nuts3')!;
    await page.goto(`analytics?places=${county.id}`);
    const field = page.locator('lx-compare-panel').getByRole('combobox').first();
    await expect(field).not.toHaveValue('');
    // Measured on a settled page: the compare chart drawn, its files loaded.
    await expect(page.locator('lx-compare-panel lx-line-chart canvas').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    await watchEvents(page);
    await watchKeys(page);
    // Opening the full list: the first rows at once, the rest drawn in steps.
    await field.click();
    await expect(page.getByRole('option').first()).toBeVisible();
    const open = await take(page, ['pointerdown', 'pointerup', 'click', 'mousedown', 'mouseup']);
    // Scrolling to the end of the list draws more rows each time.
    for (let i = 0; i < scrolls; i++) {
      await page
        .locator('.lx-indicator-select-panel')
        .evaluate((list) => list.scrollTo({ top: list.scrollHeight }));
      await page.waitForTimeout(250);
    }
    const drawn = await page.getByRole('option').count();
    await page.keyboard.type(folded(units.name).slice(0, 12), { delay: 80 });
    await expect(page.getByRole('option').first()).toContainText(/./);
    await page.waitForTimeout(300);
    const typing = await take(page, KEYS);
    const worst = Math.max(0, ...typing);
    const keys = await page.evaluate(() =>
      (window as unknown as { __lxKeys: number[] }).__lxKeys.map((t) => Math.round(t)),
    );
    const sorted = [...keys].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    console.log(
      `PICKER scrolls=${scrolls} drawn=${drawn} open worst=${Math.max(0, ...open)}ms keystroke events ≥16ms: ${typing.length}/${KEYS.length * 12}, worst ${worst}ms [${typing.join(',')}]`,
    );
    console.log(
      `PICKER scrolls=${scrolls} main-thread per keystroke: median ${median}ms, worst ${sorted.at(-1)}ms [${keys.join(',')}]`,
    );
    // A collapse alarm only (machine under load): each keystroke's work ends within 200 ms.
    expect(sorted.at(-1) ?? 0).toBeLessThan(200);
    await page.keyboard.press('Escape');
  });
}
