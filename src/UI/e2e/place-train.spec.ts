import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// "By train to work" on a locality's page (view `train-to-work`, ADR-0104): every train shown is in the published
// timetable on that day, between stations of the two places. Skips itself where the country does not fill the view.

interface Timetable {
  stations: { code: string; name: string; placeId?: string }[];
  trains: {
    calendars: { from: string; to: string; days: number }[];
    stops: { station: string; arrival?: number; departure?: number }[];
  }[];
}

const DATA = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const json = <T>(path: string) => JSON.parse(readFileSync(join(DATA, path), 'utf8')) as T;
const filled = () =>
  existsSync(join(DATA, 'content', 'RO.json')) &&
  existsSync(join(DATA, 'timetables', 'RO.json')) &&
  !!json<{ views?: { id: string }[] }>('content/RO.json').views?.some(
    (v) => v.id === 'train-to-work',
  );
const place = (name: string) => published.entity('lau', name).id;

/** Wednesday 13 January 2027, inside the timetable's validity and no public holiday. */
const DAY = '2027-01-13';
const WEDNESDAY_BIT = 1 << 2;

const clock = (s: number) =>
  `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;

/** Every direct ride of the day from one place to another, as the page writes it: "06:21 → 07:21". */
function rides(from: string, to: string): Set<string> {
  const { stations, trains } = json<Timetable>('timetables/RO.json');
  const placeOf = new Map(stations.map((s) => [s.code, s.placeId]));
  const found = new Set<string>();
  for (const { calendars, stops } of trains) {
    if (!calendars.some((c) => c.from <= DAY && DAY <= c.to && c.days & WEDNESDAY_BIT)) {
      continue;
    }
    stops.forEach((a, i) => {
      for (const b of stops.slice(i + 1)) {
        if (placeOf.get(a.station) === from && placeOf.get(b.station) === to) {
          found.add(`${clock(a.departure ?? 0)} → ${clock(b.arrival ?? 0)}`);
        }
      }
    });
  }
  return found;
}

async function open(page: Page, id: string, base = ''): Promise<Locator> {
  await page.clock.setFixedTime(new Date(`${DAY}T10:00:00Z`));
  await page.goto(`${base}places/${id}?tab=transport`);
  const card = page.getByTestId('place-train');
  await expect(card.getByTestId('train-validity')).toBeVisible();
  return card;
}

test.beforeEach(() => {
  test.skip(!filled(), 'The country does not fill the view');
});

test('Avrig: every train there and back is in the timetable that day; the Overview links here', async ({
  page,
}) => {
  const id = place('Oraș Avrig');
  const card = await open(page, id);
  await expect(card.locator('caption')).toHaveText('Direct trains on Wednesday, 13 January 2027');
  const sibiu = place('Municipiul Sibiu');
  const row = card.locator(`[data-place="${sibiu}"]`);
  await expect(row).toContainText('employees per employed resident');
  for (const [way, raw] of [
    ['there', rides(id, sibiu)],
    ['back', rides(sibiu, id)],
  ] as const) {
    const shown = await row.locator(`[data-way="${way}"] li .lx-num`).allTextContents();
    expect(shown.length).toBeGreaterThan(0);
    for (const ride of shown) {
      expect(raw).toContain(ride);
    }
  }
  // Beside the place's name, the row links to the trip on the map.
  await expect(row.locator('a[href*="/gods-eye?"]')).toHaveCount(1);
  await row.getByRole('link', { name: 'Municipiul Sibiu', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/places/${sibiu}`));

  await page.goto(`places/${id}`);
  await page
    .getByTestId('place-view-links')
    .getByRole('link', { name: 'By train to work' })
    .click();
  await expect.poll(() => param(page, 'tab')).toBe('transport');
  await expect(page.getByTestId('place-train')).toBeVisible();
});

test('the reader can choose another day', async ({ page }) => {
  const card = await open(page, place('Oraș Avrig'));
  await card.getByTestId('train-day').fill('2027-01-17');
  await card.getByTestId('train-day').dispatchEvent('change');
  await expect(card).toContainText('Sunday, 17 January 2027');
});

test('a county has no such view, and the timetable is not asked for elsewhere', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.goto(`places/${published.entity('nuts3', 'Sibiu').id}?tab=transport`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[id^="place-ds-"]').first()).toBeVisible();
  await expect(page.getByTestId('place-train')).toHaveCount(0);
  expect(asked.filter((u) => u.includes('/timetables/'))).toEqual([]);
});

test('reads in Romanian on a 360 px phone without scrolling sideways; axe passes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const card = await open(page, place('Oraș Avrig'), '/ro/');
  await expect(card.locator('caption')).toHaveText('Trenuri directe: miercuri, 13 ianuarie 2027');
  await card.locator('summary').click();
  await expect(card).toContainText('Stații aici: Avrig Hm.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  for (const target of await card.locator('tbody a, summary, input').all()) {
    expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await audit(page, card);
});
