import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  expect,
  test as base,
  type ConsoleMessage,
  type Locator,
  type Page,
} from '@playwright/test';
import { readObservations, type PublishedValues } from '../src/app/core/data/observation-table';
import type {
  ObservationRow,
  ObservationsArtifact,
  ObservationsFile,
} from '../src/app/interfaces/observations';

/** The data shipped with the production build: expected values come from here, never from literals. */
const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

interface Entity {
  id: string;
  name: string;
  level: string;
  parentId?: string;
}

interface DatasetEntry {
  id: string;
  title: string;
  description: string;
  category: string;
  tags: string[];
  sourceIds: string[];
  status: string;
  geoLevels: string[];
  /** Every period the dataset publishes, oldest first (the catalog's `periods`). */
  periods: string[];
  observationsPath: string;
  indicators: {
    id: string;
    name: string;
    unit: string;
    decimals: number;
    formula?: string;
    direction?: string;
    /** Categorical indicators list their categories (published catalog). */
    categories?: readonly unknown[];
  }[];
  /** Source status flags with the source's labels (ADR-0009 amendment). */
  flags?: {
    code: string;
    label?: string;
    count: number;
    seriesBreak?: boolean;
    coverageGap?: boolean;
  }[];
}

export interface OverlayEntry {
  id: string;
  title: string;
  period: string;
  featureCount: number;
  status: string;
  path: string;
  sourceIds: string[];
  tiles?: { path: string; layer: string; minZoom: number; maxZoom: number };
  /** The one period its GeoJSON holds, and how many features that file has, when tiles hold the whole layer. */
  filePeriod?: string;
  fileFeatureCount?: number;
  /** The ids it was published under before (ADR-0063). */
  formerIds?: string[];
  properties: {
    id: string;
    name: string;
    kind: string;
    unit?: string;
    decimals?: number;
    bands?: { upTo?: number; rating: string; label: string }[];
    group?: string;
  }[];
}

export interface OverlayFeature {
  id: string;
  properties: Record<string, string | number | null>;
  geometry: { type: string; coordinates: unknown };
}

const jsonCache = new Map<string, unknown>();

/** Parsed once per path: the built data does not change during a run (entities.json is 416 KB). */
function readJson<T>(relativePath: string): T {
  if (!jsonCache.has(relativePath)) {
    jsonCache.set(relativePath, JSON.parse(readFileSync(join(DATA_DIR, relativePath), 'utf8')));
  }
  return jsonCache.get(relativePath) as T;
}

export const published = {
  /** The catalog's texts in a language, by their English. */
  texts: (language: string) =>
    readJson<{ texts: Record<string, string> }>(`catalog-texts/${language}.json`).texts,
  catalog: () =>
    readJson<{
      countries: { code: string; levels: { id: string; name: string; hasBoundaries: boolean }[] }[];
      datasets: DatasetEntry[];
      overlays?: OverlayEntry[];
      categories?: { id: string; name: string; parent?: string; aliases?: string[] }[];
      sources: { id: string; name: string; attribution: string }[];
    }>('catalog.json'),
  entities: () => readJson<{ entities: Entity[] }>('geo/RO/entities.json').entities,
  /** What changed, newest first (ADR-0034 amendment). */
  changelog: () =>
    readJson<{ entries: { date: string; kind: string; id: string; change: string }[] }>(
      'changelog.json',
    ),
  entity(level: string, name: string): Entity {
    const found = this.entities().filter((e) => e.level === level && e.name === name);
    if (found.length !== 1) {
      throw new Error(`Expected one ${level} named ${name}, found ${found.length}`);
    }
    return found[0];
  },
  count: (level: string) => published.entities().filter((e) => e.level === level).length,
  dataset(id: string): DatasetEntry {
    const dataset = this.catalog().datasets.find((d) => d.id === id);
    if (!dataset) {
      throw new Error(`Dataset ${id} is not in the published catalog`);
    }
    return dataset;
  },
  /**
   * Published rows of a dataset: [indicator, geo, period, value, flag?] (the flag column is optional). A dataset over
   * the split size is a manifest of yearly files (ADR-0009 amendments): their rows, joined in year order. The files are
   * read with the app's own decoder (`observation-table.ts`).
   */
  rows(datasetId: string): readonly ObservationRow[] {
    const path = this.dataset(datasetId).observationsPath;
    const file = readJson<PublishedValues | { parts: { path: string }[] }>(path);
    const files = 'parts' in file ? file.parts.map((part) => part.path) : [path];
    return files.flatMap(
      (f) => readObservations<ObservationsArtifact>(f, readJson<PublishedValues>(f)).rows,
    );
  },
  overlay(id: string): OverlayEntry {
    const overlay = this.catalog().overlays?.find((o) => o.id === id);
    if (!overlay) {
      throw new Error(`Overlay ${id} is not in the published catalog`);
    }
    return overlay;
  },
  features(id: string): OverlayFeature[] {
    return readJson<{ features: OverlayFeature[] }>(this.overlay(id).path).features;
  },
  attribution(sourceId: string): string {
    const source = this.catalog().sources.find((s) => s.id === sourceId);
    if (!source) {
      throw new Error(`Source ${sourceId} is not in the published catalog`);
    }
    return source.attribution;
  },
  /** Published value of one indicator for one place and period. */
  value(datasetId: string, indicatorId: string, geoId: string, period: string): number {
    const row = this.rows(datasetId).find(
      (r) => r[0] === indicatorId && r[1] === geoId && r[2] === period,
    );
    if (!row) {
      throw new Error(`No ${datasetId}/${indicatorId} value for ${geoId} in ${period}`);
    }
    return row[3];
  },
};

/** An observations file as published but with other rows (fixture values), for a route to serve. */
export function withRows(file: ObservationsFile, rows: readonly ObservationRow[]): object {
  const ids = (cell: 0 | 1 | 2) => [...new Set(rows.map((r) => r[cell]))].sort();
  const [indicators, places, periods] = [ids(0), ids(1), ids(2)];
  const values = new Map(rows.map((r) => [`${r[0]}|${r[1]}|${r[2]}`, r[3]]));
  const series = indicators.flatMap((i, indicator) =>
    periods.map((p, period) => ({
      indicator,
      period,
      values: places.map((g) => values.get(`${i}|${g}|${p}`) ?? null),
    })),
  );
  return { ...file, indicators, places, periods, flags: undefined, series };
}

/** Number as the app formats it (utils/format.ts: en-GB grouping, the indicator's decimals). */
export function formatted(value: number, decimals: number): string {
  return value.toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

const OFFLINE = process.env['E2E_NETWORK'] !== '1';

/** Console messages that come from the software GPU or from the blocked basemap, not from the app. */
const IGNORED_CONSOLE = [
  /GL Driver Message/,
  /GPU stall/,
  /Failed to load resource: net::ERR_FAILED/,
];

/** The self-hosted basemap is not in the build (ADR-0019): its one probe answers 404 and the map falls back. */
function isMissingBasemap(message: ConsoleMessage): boolean {
  return (
    /status of 404/.test(message.text()) &&
    new URL(message.location().url, 'http://localhost').pathname.startsWith('/basemap/')
  );
}

/**
 * Every test: blocks other hosts (unless E2E_NETWORK=1) and fails on uncaught page errors or console errors,
 * so a test cannot pass while the app logs a problem.
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      if (OFFLINE) {
        const origin = new URL(baseURL!).origin;
        await page.route(
          (url) => url.origin !== origin,
          (route) => route.abort(),
        );
      }
      page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
      page.on('console', (message) => {
        if (
          message.type() === 'error' &&
          !IGNORED_CONSOLE.some((re) => re.test(message.text())) &&
          !isMissingBasemap(message)
        ) {
          // "Failed to load resource" names no file: add the address it came from.
          const at = message.location().url;
          problems.push(`console error: ${message.text()}${at ? ` (${at})` : ''}`);
        }
      });
      await use(problems);
      expect(problems, 'errors logged by the app').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Waits until the map has started (canvas present, no "map unavailable" notice). */
export async function mapReady(page: Page): Promise<void> {
  // The first of them: a split map or Compare draws several.
  await expect(page.locator('canvas.maplibregl-canvas').first()).toBeVisible();
  await expect(page.locator('.unavailable')).toHaveCount(0);
}

/** Query parameter of the current URL. */
export function param(page: Page, name: string): string | null {
  return new URL(page.url()).searchParams.get(name);
}

export function zoomOf(page: Page): number {
  return Number((param(page, 'view') ?? '0,0,0').split(',')[2]);
}

/** A tab of the place page (2026-12-09): its link in the tab bar and its panel. */
export function placeTab(page: Page, id: string): { link: Locator; panel: Locator } {
  return {
    link: page.locator(`[data-testid="place-tabs"] a[data-tab="${id}"]`),
    panel: page.locator(`#place-tab-panels > div.tab-panel[data-tab-panel="${id}"]`),
  };
}

/** On a wide window a category's tab stands under its theme: opens the theme when the tab is not in sight. */
export async function showPlaceTab(page: Page, id: string): Promise<void> {
  const { link } = placeTab(page, id);
  await expect(link).toBeAttached();
  if (!(await link.isVisible())) {
    // The theme's name is the nearest one before its tabs.
    await link.locator('xpath=../preceding-sibling::li[contains(@class, "theme")][1]/a').click();
    await expect(link).toBeVisible();
  }
}

/**
 * Opens a tab of the place page with its link and waits until it is the current one: the link marked
 * `aria-current="page"`, its panel shown and the address naming it (`?tab=<id>`; the Overview has none). Returns the
 * panel.
 */
export async function openPlaceTab(page: Page, id: string): Promise<Locator> {
  const { link, panel } = placeTab(page, id);
  await showPlaceTab(page, id);
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
  await expect(panel).toBeVisible();
  if (id === 'overview') {
    await expect.poll(() => param(page, 'tab')).toBeNull();
  } else {
    await expect.poll(() => param(page, 'tab')).toBe(id);
  }
  return panel;
}

/** Opens the place-page tab whose panel holds `part` (all panels are in the page, the others hidden). */
export async function openPlaceTabOf(page: Page, part: Locator): Promise<Locator> {
  await buildEveryPlaceTab(page);
  const first = part.first();
  await expect(first).toBeAttached();
  const id = await first.evaluate(
    (el) => el.closest('#place-tab-panels > div.tab-panel')?.getAttribute('data-tab-panel') ?? null,
  );
  expect(id, 'the part is in a tab panel').not.toBeNull();
  return openPlaceTab(page, id!);
}

/**
 * Builds every panel of the place page: a tab's panel is built when first opened (`builtTabs`, ADR-0078 amendment), so
 * each one not built yet is opened, then the one that was open. For a test that looks at every tab.
 */
export async function buildEveryPlaceTab(page: Page): Promise<void> {
  const panels = page.locator('#place-tab-panels > div.tab-panel');
  await expect(panels.first()).toBeAttached();
  const { unbuilt, open } = await panels.evaluateAll((all) => ({
    unbuilt: all
      .filter((el) => el.childElementCount === 0)
      .map((el) => el.getAttribute('data-tab-panel')!),
    open: all.find((el) => !el.hasAttribute('hidden'))!.getAttribute('data-tab-panel')!,
  }));
  for (const id of unbuilt.length > 0 ? [...unbuilt, open] : []) {
    await openPlaceTab(page, id);
  }
}

/**
 * Shows every panel of the place page at once, as the page was before its tabs, for one axe run over the whole page: axe skips hidden panels, and one run per tab walks the ~47k-element page each
 * time (over 180 s). Returns the function that hides them again; the app re-hides them on the next change of tab.
 */
export async function showEveryPlaceTab(page: Page): Promise<() => Promise<void>> {
  const mark = 'data-lx-shown-for-test';
  await buildEveryPlaceTab(page);
  await page.evaluate((name) => {
    for (const el of document.querySelectorAll('#place-tab-panels > div.tab-panel[hidden]')) {
      el.removeAttribute('hidden');
      el.setAttribute(name, '');
    }
  }, mark);
  return () =>
    page.evaluate((name) => {
      for (const el of document.querySelectorAll(`[${name}]`)) {
        el.setAttribute('hidden', '');
        el.removeAttribute(name);
      }
    }, mark);
}
