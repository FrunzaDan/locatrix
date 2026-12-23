import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, formatted, published, test } from './fixtures';

// The people behind a percentage (ADR-0103): a share of a small group says its counts and three years together, and has
// no rank or verdict on the place page, in its details or in Explore. Expected numbers come from the built files.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const EXAM = { dataset: 'ro-national-evaluation', indicator: 'en_share_average_5' };

interface PlaceFile {
  readonly datasets: readonly {
    readonly id: string;
    readonly periods: readonly string[];
    readonly indicators: readonly {
      readonly id: string;
      readonly values: readonly (number | null)[];
      readonly latest?: { readonly period: string; readonly flag?: string; readonly rank?: number };
    }[];
  }[];
}

const village = () => published.entity('lau', 'Biertan');

/** The place's exam counts of the latest year and of the last three together, as its file publishes them. */
function exam() {
  const path = join(DATA_DIR, 'places', 'RO', 'lau', `${village().id}.json`);
  const file = JSON.parse(readFileSync(path, 'utf8')) as PlaceFile;
  const dataset = file.datasets.find((d) => d.id === EXAM.dataset)!;
  const values = (id: string) => dataset.indicators.find((i) => i.id === id)!.values.slice(-3);
  const [passed, present] = [values('en_candidates_average_5'), values('en_candidates_present')];
  const sum = (v: readonly (number | null)[]) => v.reduce<number>((a, b) => a + (b ?? 0), 0);
  return {
    latest: dataset.indicators.find((i) => i.id === EXAM.indicator)!.latest!,
    counts: `${passed.at(-1)} of ${present.at(-1)} candidates`,
    pooled: `${sum(passed)} of ${sum(present)} candidates (${formatted((sum(passed) / sum(present)) * 100, 1)}`,
  };
}

test('a village’s exam result says how many pupils it is about, and is not ranked', async ({
  page,
}) => {
  const { latest, counts, pooled } = exam();
  expect(latest.rank).toBeUndefined();
  await page.goto(`places/${village().id}`);
  const step = page.getByTestId('place-theme-step').filter({ hasText: counts });
  await expect(step).toContainText(pooled);
  await expect(step).toContainText('small group (fewer than 20), not ranked');
  await expect(step).not.toContainText(/worse than|better than|lowest|highest/i);
  await audit(page);

  await step.getByTestId('value-details').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('value-details-counts')).toHaveText(counts);
  await expect(dialog.getByTestId('value-details-rank')).toHaveCount(0);
});

test('Explore gives the village its value and flag, and no rank', async ({ page }) => {
  await page.goto(
    `explore?dataset=${EXAM.dataset}&indicator=${EXAM.indicator}&level=lau&place=${village().id}`,
  );
  const panel = page.locator('lx-entity-panel');
  await expect(panel).toContainText('small group (fewer than 20), not ranked');
  await expect(panel).not.toContainText(/worse than|better than|\d(st|nd|rd|th) (best|worst)/i);
});

test('a hospital distance that is withheld says why', async ({ page }) => {
  const withheld = published
    .entities()
    .find(
      (e) =>
        e.level === 'nuts3' &&
        !JSON.stringify(
          JSON.parse(readFileSync(join(DATA_DIR, 'places', 'RO', 'nuts3', `${e.id}.json`), 'utf8'))
            .datasets,
        ).includes('hospital_distance_km'),
    );
  test.skip(!withheld, 'Every county has a hospital distance');
  await page.goto(`places/${withheld!.id}?topic=health-and-care`);
  await expect(page.getByTestId('place-themes')).toContainText('No distance is shown here');
});
