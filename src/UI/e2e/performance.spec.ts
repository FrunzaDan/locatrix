import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Page } from '@playwright/test';
import { expect, mapReady, published, test } from './fixtures';
import { liveLayers, liveUrl, stubLive } from './live-stub';

// Performance budgets (roadmap E, plan 2026-12-04g question 4): per page, on a fresh context (no cache), the bytes
// by kind (raw and gzip: the e2e server does not compress, a static host does), the request count, DOMContentLoaded
// and the time until the page is ready. A page over its budget fails. Budgets are in performance-budget.json:
// bytes and counts are today's measurement + 15 %, times are measured x 2 (they vary with machine load). The catalog
// is measured x 2: it grows with every dataset, and adding data must not fail the budget (owner, 2026-12-22).
// Update after a change that legitimately moves a number: UPDATE_BUDGET=1 npm run e2e -- e2e/performance.spec.ts
// (rewrites the JSON from the new measurement; commit the diff). Needs `npm run build` first.

const BUDGET_FILE = join(__dirname, 'performance-budget.json');
const UPDATE = process.env['UPDATE_BUDGET'] === '1';
const BYTE_MARGIN = 1.15;
/** Room for about as many datasets again as when it was measured. */
const CATALOG_FACTOR = 2;
const TIME_FACTOR = 2;
// Software WebGL map pages measured 1.7-10 s (machine load average 28 while seven agents ran): a floor keeps the budget a collapse alarm, not a coin flip.
const READY_FLOOR_MS = 15_000;
const DCL_FLOOR_MS = 3000;

/**
 * The catalog's files (ADR-0044): catalog.json, catalog-details.json, catalog-texts/<language>[.details].json and
 * catalog-descriptions/<dataset>[.<language>].json (wave 15 amendment).
 */
const CATALOG_FILE = /\/data\/catalog(\.json|-details\.json|-texts\/|-descriptions\/)/;
/** Text bodies the server would compress; others (fonts, images, tiles) are already compressed. */
const TEXT_TYPE = /json|javascript|css|html|svg|xml|text\//;
/** A string only the echarts-gl chunk contains (the library's own name; checked against the build) (ADR-0028): the chunk holding it is "the echarts-gl chunk". */
const GL_MARKER = 'echarts-gl';

type Kind = 'js' | 'css' | 'data' | 'other';

interface Measurement {
  jsRaw: number;
  jsGzip: number;
  cssRaw: number;
  cssGzip: number;
  dataRaw: number;
  dataGzip: number;
  /** The catalog's files (ADR-0044: core, details, texts), a part of `data`. */
  catalogRaw: number;
  catalogGzip: number;
  otherRaw: number;
  requests: number;
  domContentLoadedMs: number;
  readyMs: number;
}

interface PageBudget {
  comment: string;
  budget: Measurement;
}

interface BudgetFile {
  comment: string;
  pages: Record<string, PageBudget>;
}

interface Result {
  measurement: Measurement;
  /** URLs of the largest responses, for the report. */
  biggest: { file: string; raw: number; gzip: number }[];
  glFetched: boolean;
}

const results = new Map<string, Result>();

function kindOf(url: string, contentType: string): Kind {
  const path = new URL(url).pathname;
  if (path.includes('/data/')) return 'data';
  if (/javascript/.test(contentType) || path.endsWith('.js')) return 'js';
  if (/css/.test(contentType) || path.endsWith('.css')) return 'css';
  return 'other';
}

/** Loads the address on a fresh context (this test's page: no cache, no earlier visit), measures, and waits for `ready`. */
async function measure(
  page: Page,
  address: string,
  ready: (page: Page) => Promise<void>,
): Promise<Result> {
  const pending: Promise<{
    url: string;
    kind: Kind;
    raw: number;
    gzip: number;
    gl: boolean;
  } | null>[] = [];
  page.on('response', (response) => {
    pending.push(
      (async () => {
        if (response.status() >= 300 && response.status() < 400) return null;
        try {
          const body = await response.body();
          const type = response.headers()['content-type'] ?? '';
          const text = TEXT_TYPE.test(type);
          const kind = kindOf(response.url(), type);
          return {
            url: response.url(),
            kind,
            raw: body.length,
            gzip: text ? gzipSync(body).length : body.length,
            gl: kind === 'js' && body.includes(GL_MARKER),
          };
        } catch {
          return null; // a request cancelled by the page (a basemap probe, an aborted fetch)
        }
      })(),
    );
  });

  const started = Date.now();
  await page.goto(address);
  await ready(page);
  const readyMs = Date.now() - started;
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
  // The shell loads the search button `@defer (on idle)` (the palette itself loads on first use, UX wave 3): every
  // visitor gets it, but whether it landed before network idle was a race (the dashboard measured 649,504 or 793,205 B
  // on one build). Wait for it, so every page with the shell counts it; the embed pages have no shell and skip the wait.
  if (!/(^|\/)embed\//.test(address)) {
    await page.locator('#lx-search-trigger').waitFor({ state: 'attached', timeout: 10_000 });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
  }
  // A map fetches more boundary tiles once its camera settles, sometimes after network idle (God's Eye measured
  // 381,154 or 736,743 B on one build): wait until no request has started for 2 s, so the settled view always counts.
  if (await page.locator('canvas.maplibregl-canvas').count()) {
    await quiet(page, 2_000, 10_000);
  }
  const domContentLoadedMs = await page.evaluate(() => {
    const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    return Math.round(entry.domContentLoadedEventEnd);
  });

  const responses = (await Promise.all(pending)).filter((r) => r !== null);
  const sum = (kind: Kind, field: 'raw' | 'gzip') =>
    responses.filter((r) => r.kind === kind).reduce((total, r) => total + r[field], 0);
  const catalog = (field: 'raw' | 'gzip') =>
    responses
      .filter((r) => CATALOG_FILE.test(new URL(r.url).pathname))
      .reduce((total, r) => total + r[field], 0);
  const measurement: Measurement = {
    jsRaw: sum('js', 'raw'),
    jsGzip: sum('js', 'gzip'),
    cssRaw: sum('css', 'raw'),
    cssGzip: sum('css', 'gzip'),
    dataRaw: sum('data', 'raw'),
    dataGzip: sum('data', 'gzip'),
    catalogRaw: catalog('raw'),
    catalogGzip: catalog('gzip'),
    otherRaw: sum('other', 'raw'),
    requests: responses.length,
    domContentLoadedMs,
    readyMs,
  };
  const biggest = [...responses]
    .sort((a, b) => b.gzip - a.gzip)
    .slice(0, 3)
    .map((r) => ({ file: new URL(r.url).pathname, raw: r.raw, gzip: r.gzip }));
  return { measurement, biggest, glFetched: responses.some((r) => r.gl) };
}

function loadBudget(): BudgetFile {
  return JSON.parse(readFileSync(BUDGET_FILE, 'utf8')) as BudgetFile;
}

/** The first UAT that has a published place file (catalog `places`), so no id is hard-coded. */
/** The finest level is the last one in the catalog. */
function firstUatWithPlaceFile(): string {
  const files = published.catalog().countries[0] as { places?: { path: string } };
  const level = published.catalog().countries[0].levels.at(-1)!.id;
  const dir = join(
    __dirname,
    '..',
    'dist',
    'locatrix-web',
    'browser',
    'data',
    files.places?.path ?? '',
    level,
  );
  const uat = published
    .entities()
    .find((e) => e.level === level && existsSync(join(dir, `${e.id}.json`)));
  if (!uat) throw new Error('No UAT with a place file in the published data');
  return uat.id;
}

const mainContent = async (page: Page) => {
  await expect(page.locator('main h1, h1').first()).toBeVisible();
};

/** The heading, then the Overview's map (UX waves 3–5): measured with what the map loads, not before it (it raced). */
const contentAndMap = async (page: Page) => {
  await mainContent(page);
  await mapReady(page);
};

interface PageCase {
  name: string;
  address: () => string;
  ready: (page: Page) => Promise<void>;
  /** Only the Analytics 3D tab may fetch the echarts-gl chunk. */
  expectGl?: boolean;
  /** Before the page opens (the live feed's stub); returns the feed URLs it saw asked, checked after. */
  setup?: (page: Page) => Promise<string[]>;
}

const CASES: PageCase[] = [
  { name: 'dashboard', address: () => 'dashboard', ready: mainContent },
  { name: 'explore', address: () => 'explore', ready: mapReady },
  { name: 'gods-eye', address: () => 'gods-eye', ready: mapReady },
  // Scheduled trains (ADR-0051, wave 16 T): the timetable file loads when the overlay is switched on.
  {
    name: 'gods-eye-trains',
    address: () => 'gods-eye',
    ready: async (page) => {
      await mapReady(page);
      await page.locator('.layers').getByRole('switch', { name: 'Scheduled trains' }).click();
      await expect(page.getByTestId('timetable-count')).toBeVisible();
    },
  },
  { name: 'place-uat', address: () => `places/${firstUatWithPlaceFile()}`, ready: contentAndMap },
  {
    name: 'analytics-compare',
    address: () => 'analytics?tab=compare',
    ready: async (page) => {
      await expect(page.locator('mat-tab-group')).toBeVisible();
    },
  },
  {
    name: 'analytics-3d',
    address: () => 'analytics?tab=correlation3d',
    ready: async (page) => {
      await expect(page.locator('lx-scatter3d-chart canvas').first()).toBeVisible();
    },
    expectGl: true,
  },
  { name: 'datasets', address: () => 'datasets', ready: mainContent },
  // The dataset page reads the catalog's details (ADR-0044); the first listed dataset, so no id is hard-coded.
  {
    name: 'dataset-detail',
    address: () => `datasets/${published.catalog().datasets[0].id}`,
    ready: contentAndMap,
  },
  // The Romanian build loads the core part of its texts, and the details part on the dataset page (ADR-0044).
  { name: 'dashboard-ro', address: () => '../ro/dashboard', ready: mainContent },
  // Explore shows one indicator's description: its dataset's descriptions file, not the details (ADR-0044, wave 15).
  { name: 'explore-ro', address: () => '../ro/explore', ready: mapReady },
  {
    name: 'dataset-detail-ro',
    address: () => `../ro/datasets/${published.catalog().datasets[0].id}`,
    ready: contentAndMap,
  },
  { name: 'about', address: () => 'about', ready: mainContent },
  // A live layer on (ADR-0050, wave 16): the feed stubbed with the strongest published earthquakes, counted as "other"
  // bytes (not /data/); one request to the catalog's URL for the default window.
  {
    name: 'gods-eye-live',
    address: () => `gods-eye?live=${liveLayers()[0].id}`,
    ready: async (page) => {
      await mapReady(page);
      await expect(page.locator('lx-gods-eye-live .chip')).toContainText('is live.');
    },
    setup: (page) => stubLive(page),
  },
  {
    name: 'embed-map',
    address: () => 'embed/map?dataset=ro-school-network&indicator=education_units&level=nuts3',
    ready: mapReady,
  },
];

/** Waits until no request has started for `calm` ms (at most `limit` ms in all). */
async function quiet(page: Page, calm: number, limit: number): Promise<void> {
  let last = Date.now();
  const onRequest = () => (last = Date.now());
  page.on('request', onRequest);
  const end = Date.now() + limit;
  while (Date.now() - last < calm && Date.now() < end) {
    await page.waitForTimeout(250);
  }
  page.off('request', onRequest);
}

test.describe('performance budget', () => {
  // One worker runs them in order, so the last test can write the budget file from every measurement.
  test.describe.configure({ mode: 'serial' });

  for (const c of CASES) {
    test(`${c.name} stays within its budget`, async ({ page }) => {
      const asked = c.setup ? await c.setup(page) : null;
      const result = await measure(page, c.address(), c.ready);
      if (asked) {
        const layer = liveLayers()[0];
        console.log(`PERF ${c.name} live feed requests=${asked.length} ${JSON.stringify(asked)}`);
        expect(asked).toEqual([liveUrl(layer, 'day')]);
      }
      results.set(c.name, result);
      console.log(
        `PERF ${c.name} ${JSON.stringify(result.measurement)} biggest=${JSON.stringify(result.biggest)} gl=${result.glFetched}`,
      );

      // The echarts-gl chunk (1.8 MB) loads on the 3D tab and nowhere else (ADR-0028).
      expect(result.glFetched, `echarts-gl chunk fetched on ${c.name}`).toBe(!!c.expectGl);

      if (UPDATE) return;
      const budget = loadBudget().pages[c.name];
      expect(budget, `no budget for ${c.name} in performance-budget.json`).toBeTruthy();
      for (const [key, limit] of Object.entries(budget.budget) as [keyof Measurement, number][]) {
        expect(result.measurement[key], `${c.name}: ${key}`).toBeLessThanOrEqual(limit);
      }
    });
  }

  test('writes the budget file when UPDATE_BUDGET=1', async () => {
    test.skip(!UPDATE, 'set UPDATE_BUDGET=1 to rewrite performance-budget.json');
    expect(results.size).toBe(CASES.length);
    const date = new Date().toISOString().slice(0, 10);
    const file: BudgetFile = {
      comment:
        `Measured ${date} by e2e/performance.spec.ts on a fresh Chromium context against the production build (no cache, ` +
        `uncompressed e2e server, gzip computed with node zlib). Bytes and request counts: measurement + 15 %. ` +
        `The catalog: measurement x 2, inside the data limits too, so new datasets fit. ` +
        `Times: measurement x 2 with a 15 s floor for ready and 3 s for DOMContentLoaded (they vary with machine load; they catch a collapse, not a 10 % change). ` +
        `Regenerate: UPDATE_BUDGET=1 npm run e2e -- e2e/performance.spec.ts`,
      pages: {},
    };
    for (const c of CASES) {
      const m = results.get(c.name)!.measurement;
      const up = (n: number) => Math.ceil(n * BYTE_MARGIN);
      // The catalog is a part of `data`: its extra room counts there too, or the data limit would fail first.
      const data = (all: number, catalog: number) => up(all - catalog) + catalog * CATALOG_FACTOR;
      file.pages[c.name] = {
        comment: `Measured ${date}: ${m.requests} requests, JS ${m.jsRaw} B (${m.jsGzip} gzip), data ${m.dataRaw} B (${m.dataGzip} gzip), of which catalog ${m.catalogRaw} B (${m.catalogGzip} gzip), DOMContentLoaded ${m.domContentLoadedMs} ms, ready ${m.readyMs} ms.`,
        budget: {
          jsRaw: up(m.jsRaw),
          jsGzip: up(m.jsGzip),
          cssRaw: up(m.cssRaw),
          cssGzip: up(m.cssGzip),
          dataRaw: data(m.dataRaw, m.catalogRaw),
          dataGzip: data(m.dataGzip, m.catalogGzip),
          catalogRaw: m.catalogRaw * CATALOG_FACTOR,
          catalogGzip: m.catalogGzip * CATALOG_FACTOR,
          otherRaw: up(m.otherRaw),
          requests: up(m.requests),
          domContentLoadedMs: Math.max(DCL_FLOOR_MS, m.domContentLoadedMs * TIME_FACTOR),
          readyMs: Math.max(READY_FLOOR_MS, m.readyMs * TIME_FACTOR),
        },
      };
    }
    writeFileSync(BUDGET_FILE, JSON.stringify(file, null, 2) + '\n');
  });
});
