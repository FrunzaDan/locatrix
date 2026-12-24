import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, test, zoomOf } from './fixtures';

// The departures of a city stop (ADR-0116) at a fixed date and time. The lines, times and destinations below were read
// by hand from the feeds' stop_times.txt, trips.txt, routes.txt and calendar.txt (CTP Cluj and TPBI, downloaded 2026-12).

const INDEX = JSON.parse(
  readFileSync(
    join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'transit', 'RO', 'index.json'),
    'utf8',
  ),
) as { feeds: { id: string; validFrom: string; validTo: string }[] };

/** A Monday inside both timetables' validity. */
const DATE = '2027-01-04';
/** "Memorandumului Nord" in Cluj-Napoca: many lines, every time given by the feed. */
const CLUJ = { feed: 'gtfs-ro-cluj', stop: '18' };
/** "Mihai Bravu", platform 1, of the Bucharest metro: the feed gives M1 and M3 no time here. */
const METRO = { feed: 'gtfs-tpbi', stop: '14712T' };

/** "Aeroport Terminal" in Cluj-Napoca: only line A1 serves it, and the feed gives how often it runs, not when. */
const HEADWAY = { feed: 'gtfs-ro-cluj', stop: '742' };
/** "Piața Victoriei" in Bucharest: N1 leaves it all night, about every half an hour. */
const NIGHT = { feed: 'gtfs-tpbi', stop: '11071' };

const address = (
  { feed, stop }: { feed: string; stop: string },
  time: string,
  date: string = DATE,
) => `gods-eye?stop=${feed}/${stop}&tdate=${date}&ttime=${time}`;
const card = (page: Page) => page.getByRole('complementary', { name: 'Stop details' });
const rows = (page: Page) => card(page).getByTestId('city-stop-rows').getByRole('listitem');

/** The expected rows are of the timetable of 2026-27: a later one has others. */
function needsTimetable(...ids: string[]): void {
  for (const id of ids) {
    const feed = INDEX.feeds.find((f) => f.id === id);
    test.skip(
      !feed || DATE < feed.validFrom || DATE > feed.validTo,
      `${id} is no longer valid on ${DATE}: read new departures by hand`,
    );
  }
}

test('a link opens the stop with the departures its timetable has', async ({ page }) => {
  needsTimetable(CLUJ.feed);
  await page.goto(address(CLUJ, '0800'));
  await mapReady(page);
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Memorandumului Nord');
  await expect(card(page)).toContainText('Scheduled, not live');
  // Trips 13_0_LV_15_0738, 58_1_LV_18_0752, 54_0_LV_4_0737, 14_1_LV_25_0742, 90_1_LV_20_0738, 53_1_LV_27_0739, 23_1_LV_21_0744.
  const expected: [string, string, string][] = [
    ['08:00', '24B', 'VIVO Sosire'],
    ['08:00', '9', 'Disp. Bucium'],
    ['08:01', '7', 'Izlazului'],
    ['08:02', '25', 'Disp. Clăbucet'],
    ['08:02', '30U', 'Fântanele'],
    ['08:03', '6', 'Disp. Clăbucet'],
    ['08:05', '30', 'Disp. Grigorescu'],
  ];
  await expect(rows(page)).toHaveCount(8);
  for (const [time, line, destination] of expected) {
    await expect(
      rows(page)
        .filter({ hasText: time })
        .filter({ hasText: ` ${line} → ${destination}` }),
    ).toHaveCount(1);
  }
  await expect(rows(page).last()).toContainText('08:06');
  await expect(rows(page).first()).toContainText('under way');
  // The map went to the stop, and shows the others around it.
  await expect.poll(() => zoomOf(page)).toBeGreaterThanOrEqual(14);
  await expect(page.locator('lx-gods-eye-transit')).toContainText('Choose a stop on the map');
  await audit(page, card(page));
});

test('a time the publisher does not give is marked, and the card says why', async ({ page }) => {
  needsTimetable(METRO.feed);
  await page.goto(address(METRO, '0744'));
  await mapReady(page);
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Mihai Bravu, platform 1');
  // Trip MREX_LV_968_1_1205: 07:40 two stops before, 07:50 two stops after; MREX_LV_970_1_3405: 07:43 and 07:53.
  await expect(rows(page).nth(0)).toContainText(/about 07:45\s*Metro M1 → Republica/);
  await expect(rows(page).nth(1)).toContainText(/about 07:48\s*Metro M3 → Anghel Saligny/);
  await expect(card(page).getByTestId('city-stop-about')).toContainText(
    'the publisher gives these trips no time at this stop',
  );
  // One line alone, with the first and last of its day.
  await card(page).getByRole('button', { name: 'Metro M3', exact: true }).click();
  await expect(rows(page).first()).toContainText('about 07:48');
  await expect(rows(page).filter({ hasText: 'Metro M1' })).toHaveCount(0);
  await expect(card(page).getByTestId('city-stop-day')).toContainText(
    'Metro M3: from here between',
  );
});

test('a stop is found by its name with the keyboard alone, and its vehicle followed', async ({
  page,
}) => {
  needsTimetable(CLUJ.feed);
  await page.goto(`gods-eye?transit=1&view=23.587,46.7698,13&tdate=${DATE}&ttime=0800`);
  await mapReady(page);
  const panel = page.locator('lx-gods-eye-transit');
  await expect(panel).toContainText('Zoom in to see the stops');
  await panel.getByRole('searchbox', { name: 'Find a stop by name' }).focus();
  await page.keyboard.type('memorandumului nord');
  await expect(panel.getByTestId('stop-finder-status')).toHaveText('Stops found: 1');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(card(page).getByRole('heading', { level: 2 })).toBeFocused();
  await expect.poll(() => param(page, 'stop')).toBe(`${CLUJ.feed}/${CLUJ.stop}`);

  await rows(page).first().getByRole('button').press('Enter');
  const vehicle = page.locator('lx-gods-eye-vehicle-card');
  await expect(vehicle).toContainText('Memorandumului Nord');
  await vehicle.getByRole('button', { name: /^Close/ }).press('Enter');
  await expect(card(page).getByRole('heading', { level: 2 })).toBeFocused();
});

test('a stop whose only trips have no times is there, and says what is missing', async ({
  page,
}) => {
  needsTimetable(HEADWAY.feed);
  await page.goto(address(HEADWAY, '0800'));
  await mapReady(page);
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Aeroport Terminal');
  await expect(card(page).getByTestId('city-stop-without-times')).toContainText('Bus A1');
  await expect(card(page).getByTestId('city-stop-none')).toHaveText(
    'We have no departure times for this stop.',
  );
  await expect(card(page).getByTestId('city-stop-left-out')).toContainText('Trips missing here');
});

test('the last day of a timetable and a line that runs all night are said', async ({ page }) => {
  needsTimetable(METRO.feed);
  const last = INDEX.feeds.find((f) => f.id === METRO.feed)!.validTo;
  await page.goto(address(METRO, '2345', last));
  await mapReady(page);
  await expect(card(page)).toContainText(/this timetable ends on/i);

  await page.goto(address(NIGHT, '2300'));
  await mapReady(page);
  await card(page).getByRole('button', { name: 'Bus N1', exact: true }).click();
  await expect(card(page).getByTestId('city-stop-day')).toContainText(
    'Bus N1: runs through the night here',
  );
  await expect(card(page).getByTestId('city-stop-night')).toContainText('at most 2 hours apart');
});

test('the clock is back at the board’s time when the followed vehicle’s card closes', async ({
  page,
}) => {
  needsTimetable(CLUJ.feed);
  await page.goto(address(CLUJ, '0800'));
  await mapReady(page);
  const when = card(page).getByTestId('city-stop-when');
  await expect(when).toContainText('Scheduled from 08:00');
  await card(page).getByRole('button', { name: 'Show more departures' }).click();
  await rows(page).filter({ hasText: 'starts at' }).first().getByRole('button').click();
  const vehicle = page.locator('lx-gods-eye-vehicle-card');
  await expect(vehicle).toBeVisible();
  await vehicle.getByRole('button', { name: /^Close/ }).click();
  await expect(when).toContainText('Scheduled from 08:00');
});

test('a stop that no timetable has is said, not guessed', async ({ page }) => {
  await page.goto('gods-eye?stop=gtfs-ro-cluj/no-such-stop');
  await mapReady(page);
  await expect(page.locator('body')).toContainText(
    '“gtfs-ro-cluj/no-such-stop” is not a stop of a city timetable on this map.',
  );
  await expect(card(page)).toHaveCount(0);
});
