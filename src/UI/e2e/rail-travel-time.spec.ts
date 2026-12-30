import { expect, published, test } from './fixtures';

// Train time to the capital and to the county seat (ADR-0114): municipalities only, minutes, and no value where the
// timetable gives no trip. Skips itself where the dataset is not published.

const DATASET = 'ro-rail-travel-time';
const [CAPITAL, SEAT] = ['train_minutes_to_capital', 'train_minutes_to_county_seat'];

const values = () =>
  new Map(
    published.rows(DATASET).map(([indicator, geo, , value]) => [`${indicator} ${geo}`, value]),
  );

test.beforeEach(() => {
  test.skip(!published.catalog().datasets.some((d) => d.id === DATASET), 'not published');
});

test('shows both times on the page of a municipality, and none on one without trains', async ({
  page,
}) => {
  const all = values();
  const both = published
    .entities()
    .find((e) => e.level === 'lau' && all.has(`${CAPITAL} ${e.id}`) && all.has(`${SEAT} ${e.id}`))!;
  const none = published
    .entities()
    .find(
      (e) => e.level === 'lau' && !all.has(`${CAPITAL} ${e.id}`) && !all.has(`${SEAT} ${e.id}`),
    )!;
  const card = page.locator(`#place-ds-${DATASET}`);

  await page.goto(`places/${both.id}?tab=transport`);
  await expect(card).toContainText('Train time to the capital');
  await expect(card).toContainText('Train time to the county seat');
  await expect(card).toContainText('minutes');

  await page.goto(`places/${none.id}?tab=transport`);
  await expect(page.locator('#place-ds-ro-rail-service')).toBeVisible();
  await expect(card).toHaveCount(0);
});
