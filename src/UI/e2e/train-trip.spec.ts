import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, test } from './fixtures';

// Trips by train between two stations and a station's day (ADR-0115), on the real timetable at a fixed date. The trains
// and times below were read by hand from Informatică Feroviară's 2026-27 XML files on data.gov.ro (ElementTrasa OraP and
// OraS, CalendarTren), not from the app: trenuri-2026-2027_sntfc.xml, _interregional-calatori.xml, _tfc.xml.

const TIMETABLE = JSON.parse(
  readFileSync(
    join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'timetables', 'RO.json'),
    'utf8',
  ),
) as { validFrom: string; validTo: string; stations: { code: string; name: string }[] };

const code = (name: string): string => TIMETABLE.stations.find((s) => s.name === name)!.code;

/** Monday 5 April 2027. */
const DATE = '2027-04-05';
const BUCHAREST = code('București Nord Gr.A');
const CLUJ = code('Cluj Napoca');
const BRASOV = code('Brașov');
const SIBIU = code('Sibiu');
const SIGHISOARA = code('Sighișoara');

const card = (page: Page) => page.locator('lx-gods-eye-trip');
const rows = (page: Page) => card(page).getByTestId('trip-list').locator('> li');
const day = (page: Page) => page.getByTestId('station-day');

/** The railway stations' overlay: its features' ids are the timetable's codes. */
const RAIL = 'ro-rail-stations';
const stationAddress = (stationCode: string, time: string) =>
  `gods-eye?overlays=${RAIL}&feature=${RAIL}/${stationCode}&tdate=${DATE}&ttime=${time}`;

const tripAddress = (from: string, to: string, time: string, more = '') =>
  `gods-eye?tfrom=${from}&tto=${to}&tdate=${DATE}&ttime=${time}${more}`;

test('lists the next trips between two stations, with the trains and the change of the one opened', async ({
  page,
}) => {
  await page.goto(tripAddress(BUCHAREST, CLUJ, '0800'));
  await mapReady(page);
  await expect(card(page).getByTestId('trip-status')).toContainText('08:00');
  await expect(rows(page)).toHaveCount(5);
  // IR 16533 (Interregional) runs through: 08:55 to 17:58.
  await expect(rows(page).nth(0)).toContainText('08:55 → 17:58');
  await expect(rows(page).nth(0)).toContainText('9 h 3 min');
  await expect(rows(page).nth(0)).toContainText('direct');
  // IR 16567 10:30–13:04 to Brașov, then IR 10031 (Transferoviar Călători) 13:12–20:14: eight minutes to change.
  const second = rows(page).nth(1);
  await expect(second).toContainText('10:30 → 20:14');
  await expect(second).toContainText('1 change');
  await second.getByRole('button').first().click();
  await expect(second).toContainText('IR 16567');
  await expect(second).toContainText('Change at Brașov, 8 min between trains');
  await expect(second).toContainText('13:12 Brașov → 20:14 Cluj Napoca');
  await expect(second).toContainText('IR 10031');
  // IC 531 (CFR Călători) runs through: 12:59 to 20:52.
  await expect(rows(page).nth(2)).toContainText('12:59 → 20:52');

  // What it assumes is on the card.
  await expect(card(page)).toContainText('Scheduled, not live');
  await expect(card(page)).toContainText('a change of trains needs at least 5 minutes');
  await expect(card(page)).toContainText('Trains only: no buses');
  await expect(card(page)).toContainText('no prices and no free seats');
  await expect(card(page).locator('lx-source-attribution')).toContainText('Informatică Feroviară');
  await audit(page, card(page));
});

test('"Arrive by" lists the last trips in time, and the way back swaps the stations', async ({
  page,
}) => {
  await page.goto(tripAddress(BRASOV, SIBIU, '1200'));
  await mapReady(page);
  await card(page).getByRole('radio', { name: 'Arrive by' }).click();
  await expect.poll(() => param(page, 'tby')).toBe('arrival');
  await expect(rows(page)).toHaveCount(5);
  // IR 77 08:20–11:11; before it R 2101 05:50–09:47, and by IR 16537 to Mediaș 04:52, then R 10760 05:05–06:27.
  await expect(rows(page).nth(4)).toContainText('08:20 → 11:11');
  await expect(rows(page).nth(3)).toContainText('05:50 → 09:47');
  await expect(rows(page).nth(2)).toContainText('00:59 → 06:27');
  // IR-N 1643 00:02–04:22 to Mediaș, then R 2560 04:28–05:56: six minutes to change.
  await expect(rows(page).nth(1)).toContainText('00:02 → 05:56');

  await card(page).getByTestId('trip-swap').click();
  await expect.poll(() => param(page, 'tfrom')).toBe(SIBIU);
  expect(param(page, 'tto')).toBe(BRASOV);
});

test('lists trips past midnight with their date, and goes on to later ones', async ({ page }) => {
  await page.goto(tripAddress(SIGHISOARA, BRASOV, '2330'));
  await mapReady(page);
  // IR-N 1644 23:39–03:15; IR 16536 leaves its first station on Monday and Sighișoara at 00:02; R 3528 at 01:55.
  await expect(rows(page).nth(0)).toContainText('23:39 → 03:15');
  await expect(rows(page).nth(0)).toContainText('arrives on 6 Apr 2027');
  await expect(rows(page).nth(1)).toContainText('00:02 → 03:21');
  await expect(rows(page).nth(1)).toContainText('leaves on 6 Apr 2027');
  await expect(rows(page).nth(2)).toContainText('01:55 → 05:53');
  const last = await rows(page).nth(4).locator('.times').innerText();
  await card(page).getByTestId('trip-later').click();
  await expect.poll(() => param(page, 'tdate')).toBe('2027-04-06');
  await expect(rows(page).filter({ hasText: last.trim() })).toHaveCount(0);
});

test('finds stations by a part of the name without diacritics, from the layer panel', async ({
  page,
}) => {
  await page.goto(`gods-eye?trains=1&tdate=${DATE}&ttime=0800`);
  await mapReady(page);
  await page.getByTestId('trip-entry').click();
  await expect(card(page).getByTestId('trip-status')).toContainText('Choose the station');
  for (const [field, typed, name] of [
    ['trip-from', 'bucuresti nord gr.a', 'București Nord Gr.A'],
    ['trip-to', 'cluj nap', 'Cluj Napoca'],
  ]) {
    await card(page).getByTestId(field).getByRole('combobox').fill(typed);
    await page.getByRole('option', { name }).first().click();
    await expect(card(page).getByTestId(field).getByRole('combobox')).toHaveValue(name);
  }
  await expect(rows(page).nth(0)).toContainText('08:55 → 17:58');
  expect(param(page, 'tfrom')).toBe(BUCHAREST);
  expect(param(page, 'tto')).toBe(CLUJ);
});

test('a train of the trip is followed on the map, and the trips are back when its card closes', async ({
  page,
}) => {
  await page.goto(tripAddress(BUCHAREST, CLUJ, '0800'));
  await mapReady(page);
  await rows(page)
    .nth(0)
    .locator('lx-trip-rides')
    .getByRole('button', { name: /IR 16533/ })
    .click();
  const follow = page.locator('lx-gods-eye-vehicle-card');
  await expect(follow).toContainText('IR 16533');
  // The link stays the trip's while the train is followed, and the trains it borrowed are off again after.
  await page.waitForTimeout(500);
  expect([param(page, 'ttime'), param(page, 'trains')]).toEqual(['0800', null]);
  await follow.getByRole('button', { name: 'Close vehicle details' }).click();
  await expect(rows(page).nth(0)).toContainText('08:55 → 17:58');
  await expect.poll(() => param(page, 'ttime')).toBe('0800');
  expect(param(page, 'trains')).toBeNull();
});

test('a station close to the one chosen is named, and one press takes it', async ({ page }) => {
  await page.goto(tripAddress(BUCHAREST, CLUJ, '0800'));
  await mapReady(page);
  const near = card(page).getByTestId('trip-near').filter({ hasText: 'București Nord Gr.B' });
  await expect(near).toContainText('in a straight line');
  await near.getByRole('button', { name: 'Leave from București Nord Gr.B' }).click();
  await expect.poll(() => param(page, 'tfrom')).toBe(code('București Nord Gr.B'));
  await expect(card(page).getByTestId('trip-near').first()).toContainText('București Nord Gr.A');
  await expect(card(page)).toContainText('one ticket may not cover such a trip');
});

test("a station's card has its first and last train and longest gap, and starts a trip", async ({
  page,
}) => {
  await page.goto(stationAddress(SIGHISOARA, '0800'));
  await mapReady(page);
  // From the XML, 03:00 on 5 April to 03:00 on 6 April: 32 trains leave, R 3542 (03:34, to Odorhei Hm.) first, R 3528
  // (01:55, to Brașov) last; none between IR 16537 (04:32) and IR-N 347 (06:54). IC 531 and IC 532 pass without stopping.
  await expect(day(page)).toContainText('03:34 R 3542 → Odorhei');
  await expect(day(page)).toContainText('01:55 (next day) R 3528 → Brașov');
  await expect(day(page)).toContainText('32');
  await expect(day(page)).toContainText('2 h 22 min, 04:32–06:54');
  await expect(page.locator('lx-station-day')).toContainText('from 03:00 to 03:00 the next day');
  await audit(page, page.locator('lx-gods-eye-station'));

  await page.getByTestId('trip-from-here').click();
  await expect(card(page).getByTestId('trip-from').getByRole('combobox')).toHaveValue('Sighișoara');
  await card(page).getByRole('button', { name: 'Close the trip' }).click();
  await expect(day(page)).toBeVisible();
  expect(param(page, 'tfrom')).toBeNull();
});

test("a station's day before 03:00 is still the evening's", async ({ page }) => {
  await page.goto(stationAddress(SIGHISOARA, '0030'));
  await mapReady(page);
  await expect(page.locator('#station-day-title')).toContainText('Trains on 4 Apr 2027');
  await expect(day(page)).toContainText('01:55 (next day)');
});

test('the way to a station reached by train leads to more trips there', async ({ page }) => {
  // From the XML: after 08:00 the first train from Sighișoara to Mediaș is R 3501, 10:20 to 10:59, then IR 16531, 12:07 to 12:27.
  await page.goto(`${stationAddress(SIGHISOARA, '0800')}&reach=1&way=${code('Mediaș')}`);
  await mapReady(page);
  await page.getByTestId('station-way').getByRole('button', { name: 'More trips there' }).click();
  await expect(rows(page).nth(0)).toContainText('10:20 → 10:59');
  await expect(rows(page).nth(1)).toContainText('12:07 → 12:27');
  expect(param(page, 'tto')).toBe(code('Mediaș'));
});

test('a station with one train that day has no gap to show', async ({ page }) => {
  // From the XML: R 9553 (13:33, to Timișoara Nord) is the only train; the other services are replacement buses.
  await page.goto(stationAddress(code('Orșova'), '0800'));
  await mapReady(page);
  await expect(day(page)).toContainText('13:33 R 9553 → Timișoara Nord');
  await expect(day(page)).toContainText('only one train leaves');
  await expect(page.locator('lx-station-day')).toContainText(
    'Buses that replace trains are not counted',
  );
});

test('a link with an unknown station says so and still opens the planner', async ({ page }) => {
  await page.goto(tripAddress('none', CLUJ, '0800'));
  await mapReady(page);
  await expect(page.locator('lx-link-notice')).toContainText(
    '“none” is not the code of a station in the timetable',
  );
  await expect(card(page).getByTestId('trip-to').getByRole('combobox')).toHaveValue('Cluj Napoca');
});

test('the Romanian page plans a trip in Romanian', async ({ page }) => {
  await page.goto(`/ro/${tripAddress(BUCHAREST, CLUJ, '0800')}`);
  await mapReady(page);
  await expect(card(page)).toContainText('Călătorie cu trenul');
  await expect(rows(page).nth(1)).toContainText('1 schimbare');
  await expect(card(page)).toContainText('o schimbare de tren cere cel puțin 5 minute');
  await expect(card(page)).not.toContainText(/Leave after|Trains only|change/);
});
