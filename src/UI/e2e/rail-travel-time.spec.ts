import { expect, mapReady, published, test } from './fixtures';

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

test('maps the train times of the municipalities and says that they are scheduled', async ({
  page,
}) => {
  await page.goto(`explore?dataset=${DATASET}&indicator=${CAPITAL}`);
  await mapReady(page);

  await expect(page.getByRole('tab', { name: 'Municipalities' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Counties' })).toHaveCount(0);
  await expect(page.locator('main')).toContainText('Scheduled, not live');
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

test('marks a time that rests on a doubtful station, beside the value, and no other', async ({
  page,
}) => {
  const flag = published.catalog().datasets.find((d) => d.id === DATASET)?.flags?.[0];
  test.skip(!flag?.label, 'no value is marked');
  const rows = published.rows(DATASET).filter(([indicator]) => indicator === CAPITAL);
  const marked = rows.find((row) => row[4] === flag!.code)!;
  const all = published.rows(DATASET);
  const sure = rows.find((row) => !all.some((r) => r[1] === row[1] && r[4]))!;
  const card = page.locator(`#place-ds-${DATASET}`);

  await page.goto(`places/${marked[1]}?tab=transport`);
  await expect(card.locator('lx-value-flag').first()).toContainText(flag!.label!);

  await page.goto(`places/${sure[1]}?tab=transport`);
  await expect(card).toContainText('minutes');
  await expect(card.locator('lx-value-flag')).toHaveCount(0);
});
