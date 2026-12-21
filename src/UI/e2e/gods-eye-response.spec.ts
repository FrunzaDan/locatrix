import type { Page } from '@playwright/test';
import { expect, mapReady, param, published, test } from './fixtures';

// How fast God's Eye's controls answer (UX wave, owner: "make buttons more responsive (leave scene has lag)"). Each
// case clicks in the page itself and measures, with the Performance API: the time until the click's visible result
// is in the DOM (checked every animation frame), and the long tasks (> 50 ms) of the next 1.5 s, the work the map and
// the page do after it (their sum over 50 ms each is the "blocked" time). Numbers vary with machine load (software
// WebGL), so the only assertion is a collapse alarm; the numbers are printed (RESPONSE lines) for the report.

interface Timing {
  /** Click to the visible result in the DOM (a mutation observer), ms. */
  domMs: number;
  /** Click to the first animation frame that has the result, ms. */
  visibleMs: number;
  /** The click handler itself (synchronous part), ms. */
  handlerMs: number;
  longTasks: number;
  /** Sum of (duration − 50 ms) over the long tasks: the time the page could not answer another input. */
  blockedMs: number;
  maxTaskMs: number;
  /** WebGL draw calls in the 1.5 s after the click: the map's work (0 = the map did not repaint). */
  draws: number;
}

declare global {
  interface Window {
    __lxDraws?: number;
  }
}

/** Counts the page's WebGL draw calls (the map repainting) in `window.__lxDraws`. */
async function countDraws(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__lxDraws = 0;
    for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
      for (const name of ['drawElements', 'drawArrays'] as const) {
        const original = proto[name] as (...args: unknown[]) => void;
        Object.defineProperty(proto, name, {
          configurable: true,
          writable: true,
          value: function (this: unknown, ...args: unknown[]) {
            window.__lxDraws = (window.__lxDraws ?? 0) + 1;
            return original.apply(this, args);
          },
        });
      }
    }
  });
}

/** Waits until the map has not drawn for 1 s (MapLibre draws nothing while idle), up to 30 s. */
async function mapIdle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    const start = performance.now();
    let last = window.__lxDraws ?? 0;
    let quietSince = performance.now();
    while (performance.now() - start < 30_000) {
      await new Promise((r) => setTimeout(r, 100));
      const now = window.__lxDraws ?? 0;
      if (now !== last) {
        last = now;
        quietSince = performance.now();
      } else if (performance.now() - quietSince >= 1000) {
        return;
      }
    }
  });
}

/**
 * Clicks the element `target` selects and waits for `done` (both run in the page, as source text), then watches the
 * long tasks and the map's draw calls for 1.5 s.
 */
async function timeClick(page: Page, target: string, done: string): Promise<Timing> {
  return page.evaluate(
    async ({ target, done }) => {
      const tasks: PerformanceEntry[] = [];
      const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
      observer.observe({ type: 'longtask', buffered: false });
      const element = new Function(`return ${target}`)() as HTMLElement;
      const isDone = new Function(`return ${done}`) as () => boolean;
      let domMs = -1;
      const start = performance.now();
      const mutations = new MutationObserver(() => {
        if (domMs < 0 && isDone()) {
          domMs = performance.now() - start;
        }
      });
      mutations.observe(document.body, { subtree: true, childList: true, attributes: true });
      const drawsBefore = window.__lxDraws ?? 0;
      element.click();
      const handlerMs = performance.now() - start;
      if (domMs < 0 && isDone()) {
        domMs = handlerMs;
      }
      let visibleMs = -1;
      while (performance.now() - start < 10_000) {
        await new Promise((r) => requestAnimationFrame(r));
        if (isDone()) {
          visibleMs = performance.now() - start;
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 1500));
      observer.disconnect();
      mutations.disconnect();
      const after = tasks.filter((t) => t.startTime >= start - 1);
      return {
        domMs: Math.round(domMs),
        visibleMs: Math.round(visibleMs),
        handlerMs: Math.round(handlerMs),
        longTasks: after.length,
        blockedMs: Math.round(after.reduce((sum, t) => sum + Math.max(0, t.duration - 50), 0)),
        maxTaskMs: Math.round(after.reduce((max, t) => Math.max(max, t.duration), 0)),
        draws: (window.__lxDraws ?? 0) - drawsBefore,
      };
    },
    { target, done },
  );
}

function report(name: string, timing: Timing): void {
  console.log(`RESPONSE ${name}: ${JSON.stringify(timing)}`);
  // A collapse alarm only (software WebGL under load): the result must show within 2 s.
  expect(timing.visibleMs).toBeGreaterThanOrEqual(0);
  expect(timing.visibleMs).toBeLessThan(2000);
}

test.beforeEach(async ({ page }) => countDraws(page));

const settle = (page: Page) => mapIdle(page);

/** In-page test: the element is gone, or leaving (Angular's `animate.leave` class `lx-leave-…` is on it). */
const gone = (selector: string) =>
  `!document.querySelector(${JSON.stringify(selector)}) || document.querySelector(${JSON.stringify(selector)}).className.includes('lx-leave')`;

test('leaving a scene answers at once', async ({ page }) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await page.locator('.layers .scene-card').first().click();
  await expect(page.getByTestId('scene-banner')).toBeVisible();
  await expect.poll(() => param(page, 'scene')).not.toBeNull();
  await settle(page);
  const timing = await timeClick(
    page,
    `document.querySelector('[data-testid=scene-banner] .scene-leave')`,
    gone('[data-testid=scene-banner]'),
  );
  report('leave-scene', timing);
  await expect.poll(() => param(page, 'scene')).toBeNull();
});

for (const delay of [300, 1500]) {
  test(`leaving a scene ${delay} ms after opening it answers at once`, async ({ page }) => {
    await page.goto('gods-eye');
    await mapReady(page);
    await settle(page);
    await page.locator('.layers .scene-card').first().click();
    await expect(page.getByTestId('scene-banner')).toBeVisible();
    await page.waitForTimeout(delay);
    const timing = await timeClick(
      page,
      `document.querySelector('[data-testid=scene-banner] .scene-leave')`,
      gone('[data-testid=scene-banner]'),
    );
    report(`leave-scene-after-${delay}ms`, timing);
    await expect.poll(() => param(page, 'scene')).toBeNull();
  });
}

test('changing a layer of a scene leaves it at once', async ({ page }) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await page.locator('.layers .scene-card').first().click();
  await expect(page.getByTestId('scene-banner')).toBeVisible();
  await expect.poll(() => param(page, 'scene')).not.toBeNull();
  await settle(page);
  // Switch the scene's first overlay off.
  const timing = await timeClick(
    page,
    `[...document.querySelectorAll('.layers .overlay-item mat-slide-toggle button[role=switch]')].find((b) => b.getAttribute('aria-checked') === 'true')`,
    gone('[data-testid=scene-banner]'),
  );
  report('scene-overlay-off', timing);
  await expect.poll(() => param(page, 'scene')).toBeNull();
});

test('opening a scene answers at once', async ({ page }) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await settle(page);
  const timing = await timeClick(
    page,
    `document.querySelector('.layers .scene-card')`,
    `!!document.querySelector('.layers .scene-card.active, [data-testid=scene-banner]')`,
  );
  report('open-scene', timing);
});

test('the borders switch answers at once', async ({ page }) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await settle(page);
  const timing = await timeClick(
    page,
    `document.querySelector('.layers mat-slide-toggle button[role=switch]')`,
    `document.querySelector('.layers mat-slide-toggle button[role=switch]').getAttribute('aria-checked') === 'false'`,
  );
  report('borders', timing);
});

test('an overlay switch answers at once', async ({ page }) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await settle(page);
  const timing = await timeClick(
    page,
    `document.querySelectorAll('.layers .overlay-item mat-slide-toggle button[role=switch]')[0]`,
    `document.querySelectorAll('.layers .overlay-item mat-slide-toggle button[role=switch]')[0].getAttribute('aria-checked') === 'true'`,
  );
  report('overlay-on', timing);
});

test('closing and opening the layer panel answers at once', async ({ page }) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await settle(page);
  const close = await timeClick(
    page,
    `document.querySelector('.layers header button')`,
    gone('.layers'),
  );
  report('panel-close', close);
});

test('closing the dossier answers at once', async ({ page }) => {
  const levels = published.catalog().countries[0].levels.filter((l) => l.hasBoundaries);
  // The coarse level of the drill-down pair (the one above the finest).
  const coarse = levels[levels.length - 2].id;
  const county = published.entities().find((e) => e.level === coarse)!;
  await page.goto(`gods-eye?place=${county.id}`);
  await mapReady(page);
  await expect(page.locator('lx-place-dossier')).toBeVisible();
  await settle(page);
  const timing = await timeClick(
    page,
    `document.querySelector('lx-place-dossier header button[aria-label]')`,
    gone('aside.dossier'),
  );
  report('dossier-close', timing);
});

test('a layer choice answers at once', async ({ page }) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await settle(page);
  await page.getByRole('combobox', { name: 'Indicator', exact: true }).click();
  const options = page.locator('mat-option');
  await expect(options.nth(3)).toBeVisible();
  const label = (await options.nth(3).textContent())?.trim() ?? '';
  const timing = await timeClick(
    page,
    `document.querySelectorAll('mat-option')[3]`,
    `(document.querySelector('.layers lx-indicator-select input')?.value ?? '') === ${JSON.stringify(label)}`,
  );
  report('layer-select', timing);
});
