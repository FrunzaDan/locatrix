import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, test } from './fixtures';

// Scheduled trains (ADR-0051): the timetable clock in God's Eye and the next departures in the dossier, at a fixed date
// and time. The trains and times below were read by hand from Informatică Feroviară's 2026-27 XML files
// (trenuri-2026-2027_sntfc.xml, _interregional-calatori.xml, _transferoviar-calatori, downloaded 2026-12-04).

interface Station {
  code: string;
  name: string;
  placeId?: string;
  longitude?: number;
  latitude?: number;
}

const TIMETABLE = JSON.parse(
  readFileSync(
    join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'timetables', 'RO.json'),
    'utf8',
  ),
) as { version: string; validFrom: string; validTo: string; stations: Station[] };

/** Monday 4 January 2027, inside the timetable's validity. */
const DATE = '2027-01-04';
/** Sighișoara's station code in the timetables. */
const SIGHISOARA = '31217';
/** Vânători's, the next stop of the train below. */
const VANATORI = '31164';

const panel = (page: Page) => page.locator('.layers');
const dossier = (page: Page) => page.getByRole('complementary', { name: 'Place details' });
const slider = (page: Page) => page.locator('#timetable-time');
/** The timeline bar (wave B, ADR-0074): the clock's date, slider and time are there, not in the panel. */
const timeline = (page: Page) => page.locator('lx-gods-eye-timeline');

async function openClock(page: Page, address = 'gods-eye'): Promise<void> {
  await page.goto(address);
  await mapReady(page);
  await panel(page).getByRole('switch', { name: 'Scheduled trains' }).click();
  await expect(panel(page)).toContainText('Scheduled positions from the timetable, not live');
  const date = timeline(page).getByTestId('timetable-date');
  await expect(date).toHaveAttribute('min', TIMETABLE.validFrom);
  await expect(date).toHaveAttribute('max', TIMETABLE.validTo);
  await date.fill(DATE);
  await date.dispatchEvent('change');
}

/** Moves the slider to a time of day (seconds), as a pointer drag would. */
async function setTime(page: Page, seconds: number): Promise<void> {
  await slider(page).evaluate((input: HTMLInputElement, value: number) => {
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, seconds);
}

test('plays a whole day on request, never from the link, and puts the clock back', async ({
  page,
}) => {
  await page.goto(`gods-eye?trains=1&tdate=${DATE}&ttime=2345`);
  await mapReady(page);
  const time = timeline(page).getByTestId('timetable-time');
  await expect(time).toHaveText('23:45');
  await timeline(page).getByRole('button', { name: 'Play the whole day' }).click();
  await expect(timeline(page).getByTestId('train-day-count')).toContainText('Trains under way:');
  await expect(timeline(page)).toContainText('Scheduled, not live');
  // The clock has started again from midnight.
  await expect(time).toHaveText(/^0\d:/);
  await timeline(page).getByRole('button', { name: 'Pause the scheduled clock' }).click();
  await audit(page);
  await timeline(page).getByRole('button', { name: 'Stop the day' }).click();
  await expect(time).toHaveText('23:45');
});

test('places a known train between its two stops at a fixed date and time', async ({ page }) => {
  await openClock(page);
  // IR-N 1644 (CFR Călători) leaves Sighișoara at 23:39 (OraP 85140) and reaches Vânători at 00:01 (OraS 86460).
  await setTime(page, 23 * 3600 + 45 * 60);
  await expect(timeline(page).getByTestId('timetable-time')).toHaveText('23:45');
  await expect(panel(page).getByTestId('timetable-count')).toContainText(
    'Trains under way by the timetable',
  );

  await panel(page).getByRole('button', { name: 'Show as table' }).click();
  const table = page.locator('lx-timetable-table');
  await expect(table).toContainText('Trains under way on');
  await table.getByRole('searchbox').fill('1644');
  const row = table.getByRole('row', { name: /IR-N 1644/ });
  await expect(row).toContainText('Between Sighișoara and Vânători');
  await expect(row).toContainText('Brașov');
  await expect(row).toContainText('Yes');
  await expect(page.locator('body')).not.toContainText(/\bdelay|on time\b/i);
});

// The tracks file is small and made here, so the test does not depend on which legs the data has.
test('says the trains run along the railway line and credits OpenStreetMap once the tracks are loaded', async ({
  page,
}) => {
  const [from, to] = [SIGHISOARA, VANATORI].map((code) =>
    TIMETABLE.stations.find((s) => s.code === code)!,
  );
  await page.route('**/data/catalog.json', async (route) => {
    const response = await route.fetch();
    const catalog = (await response.json()) as { countries: { timetableTracks?: string }[] };
    catalog.countries[0].timetableTracks = 'timetables/RO.tracks.json';
    await route.fulfill({ response, json: catalog });
  });
  let version = '20200101-00000000';
  await page.route('**/data/timetables/RO.tracks.json', (route) =>
    route.fulfill({
      json: {
        schemaVersion: 5,
        version: '20261223-00000000',
        countryCode: 'RO',
        timetable: version,
        legs: [
          {
            from: from.code,
            to: to.code,
            metres: 1000,
            line: [from, to].map((s) => [s.longitude, s.latitude]),
          },
        ],
        credits: { attribution: '', sources: [{ id: 'osm' }], contents: [], disclaimer: '' },
      },
    }),
  );
  const trains = page.locator('lx-gods-eye-timetable');

  // Made for another timetable: straight lines, as without the file.
  await page.goto(`gods-eye?trains=1&tdate=${DATE}&ttime=2345`);
  await mapReady(page);
  await expect(trains).toContainText('Straight line between its two stops, not the track');
  await expect(trains).not.toContainText('OpenStreetMap');

  version = TIMETABLE.version;
  await page.reload();
  await mapReady(page);
  await expect(trains).toContainText(
    'Railway line between its two stops, as mapped in OpenStreetMap',
  );
  await expect(trains.locator('lx-source-attribution')).toContainText(
    '© OpenStreetMap contributors',
  );
});

test('the dossier lists the next three scheduled departures of a place with a station', async ({
  page,
}) => {
  const station = TIMETABLE.stations.find((s) => s.code === SIGHISOARA)!;
  expect(station.placeId).toBeTruthy();
  await openClock(page, `gods-eye?place=${station.placeId}`);
  await setTime(page, 17 * 3600);
  const list = dossier(page).getByTestId('timetable-departures').locator('li');
  // From the XML, Monday 4 January 2027 from 17:00 at Sighișoara: IR 10031 (Transferoviar Călători) 17:08 to
  // Cluj Napoca; IR 16021 (CFR Călători) 17:24 to Timișoara Nord; IR 16534 (Interregional Călători) 17:26 to București Nord.
  await expect(list).toHaveCount(3);
  await expect(list.nth(0)).toContainText('17:08 IR 10031 → Cluj Napoca');
  await expect(list.nth(1)).toContainText('17:24 IR 16021 → Timișoara Nord');
  await expect(list.nth(2)).toContainText('17:26 IR 16534 → București Nord');
  await expect(dossier(page)).toContainText('Next scheduled departures (timetable)');
  await expect(dossier(page)).toContainText('not live');
});

// One page load for both (wave 22, ADR-0072: the clock's setup is the slow part).
test('the time slider works from the keyboard and says its value as text; the trains panel passes axe', async ({
  page,
}) => {
  await openClock(page);
  await setTime(page, 8 * 3600);
  await audit(page);
  await slider(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(timeline(page).getByTestId('timetable-time')).toHaveText('08:01');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', '08:01');
  await page.keyboard.press('Home');
  await expect(timeline(page).getByTestId('timetable-time')).toHaveText('00:00');
});

test('the trains switch is kept in the link, across a reload and the language switch, and is off on another page', async ({
  page,
}) => {
  const toggle = () => page.locator('lx-gods-eye-timetable').getByRole('switch');
  const nav = page.getByRole('navigation', { name: 'Pages' });
  await page.goto('gods-eye');
  await mapReady(page);
  await panel(page).getByRole('switch', { name: 'Scheduled trains' }).click();
  await expect.poll(() => param(page, 'trains')).toBe('1');
  await page.reload();
  await mapReady(page);
  await expect(toggle()).toBeChecked();

  // Another page and back through the navigation: the switch belongs to the page, so it is off again.
  await nav.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await nav.getByRole('link', { name: "God's Eye" }).click();
  await mapReady(page);
  await expect(toggle()).not.toBeChecked();
  await expect.poll(() => param(page, 'layer')).not.toBeNull();
  expect(param(page, 'trains')).toBeNull();

  await toggle().click();
  await expect.poll(() => param(page, 'trains')).toBe('1');
  await page.getByRole('link', { name: 'Română' }).click();
  await expect(page).toHaveURL(/\/ro\/gods-eye\?.*trains=1/);
  await mapReady(page);
  await expect(toggle()).toBeChecked();
});

test('the clock is kept in the link (trains, tdate, ttime), restored on reload and cleared by Now', async ({
  page,
}) => {
  await page.goto(`gods-eye?trains=1&tdate=${DATE}&ttime=2345`);
  await mapReady(page);
  await expect(timeline(page).getByTestId('timetable-date')).toHaveValue(DATE);
  await expect(timeline(page).getByTestId('timetable-time')).toHaveText('23:45');

  await setTime(page, 8 * 3600 + 5 * 60);
  await expect.poll(() => param(page, 'ttime')).toBe('0805');
  expect(param(page, 'tdate')).toBe(DATE);
  expect(param(page, 'trains')).toBe('1');
  await page.reload();
  await mapReady(page);
  await expect(timeline(page).getByTestId('timetable-time')).toHaveText('08:05');
  await expect(timeline(page).getByTestId('timetable-date')).toHaveValue(DATE);

  // "Now" moved from the layer panel to the timeline's clock (wave B, ADR-0074).
  await timeline(page).getByTestId('timeline-clock').getByRole('button', { name: 'Now' }).click();
  await expect.poll(() => param(page, 'ttime')).toBeNull();
  expect(param(page, 'tdate')).toBeNull();
  expect(param(page, 'trains')).toBe('1');
});

test('the timetable is not downloaded before "Show departures", and the button lists the departures', async ({
  page,
}) => {
  // Two axe runs on God's Eye: ~22 s each even scoped to the dossier (axe walks the whole map page), 2026-12-10.
  test.setTimeout(120_000);
  const station = TIMETABLE.stations.find((s) => s.code === SIGHISOARA)!;
  const downloads: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/timetables/')) {
      downloads.push(r.url());
    }
  });
  await page.goto(`gods-eye?place=${station.placeId}&tdate=${DATE}&ttime=1700`);
  await mapReady(page);
  const button = dossier(page).getByTestId('timetable-show-departures');
  await expect(button).toBeVisible();
  expect(downloads).toEqual([]);
  expect(param(page, 'trains')).toBeNull();
  // The dossier only (ADR-0072): a11y-axe.spec.ts audits the whole God's Eye page.
  await audit(page, dossier(page));

  await button.click();
  const list = dossier(page).getByTestId('timetable-departures').locator('li');
  await expect(list).toHaveCount(3);
  await expect(list.nth(0)).toContainText('17:08 IR 10031 → Cluj Napoca');
  expect(downloads.length).toBe(1);
  await audit(page, dossier(page));
});

test("after the last train of the day the dossier lists the next day's first departures with their date", async ({
  page,
}) => {
  const station = TIMETABLE.stations.find((s) => s.code === SIGHISOARA)!;
  await page.goto(`gods-eye?place=${station.placeId}&tdate=${DATE}&ttime=2355`);
  await mapReady(page);
  await dossier(page).getByTestId('timetable-show-departures').click();
  const list = dossier(page).getByTestId('timetable-departures').locator('li');
  // From the XML: no train leaves Sighișoara on Monday 4 January 2027 after 23:55; on Tuesday 5 January the first are
  // IR 16536 (00:02, a train that started Monday) to București Nord Gr.A, R 3535 (00:06) to Mediaș, R 3528 (01:55) to Brașov.
  await expect(list).toHaveCount(3);
  await expect(list.nth(0)).toContainText('00:02 IR 16536 → București Nord Gr.A');
  await expect(list.nth(1)).toContainText('00:06 R 3535 → Mediaș');
  await expect(list.nth(2)).toContainText('01:55 R 3528 → Brașov');
  // Each says its date: none leaves on the clock's day.
  await expect(list.filter({ hasText: '5 Jan 2027' })).toHaveCount(3);
  await audit(page, dossier(page));
});

test('a link with a date outside the timetable says so and names the day shown', async ({
  page,
}) => {
  await page.goto('gods-eye?trains=1&tdate=2020-01-01');
  await mapReady(page);
  await expect(timeline(page).getByTestId('timetable-date')).toHaveValue(TIMETABLE.validFrom);
  await expect(page.locator('lx-link-notice')).toContainText(
    'The timetable does not cover 1 Jan 2020',
  );
});
