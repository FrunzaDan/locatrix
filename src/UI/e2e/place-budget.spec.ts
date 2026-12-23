import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, formatted, published, test } from './fixtures';

// "Where the local budget goes" (ADR-0104): how many of every hundred go where, from the place's own file; the comparison
// loads one year only when asked for. Expected numbers are worked out here from the built files.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const read = <T>(...path: string[]) =>
  JSON.parse(readFileSync(join(DATA_DIR, ...path), 'utf8')) as T;

interface Figure {
  readonly id: string;
  readonly group?: string;
  readonly from?: number;
  readonly to?: number;
  readonly label?: { readonly en: string };
  readonly refs: readonly { readonly datasetId: string; readonly indicatorId: string }[];
}
interface PlaceFile {
  readonly datasets: readonly {
    readonly id: string;
    readonly periods: readonly string[];
    readonly indicators: readonly { readonly id: string; readonly values: readonly number[] }[];
  }[];
}
interface YearFile {
  readonly indicators: readonly string[];
  readonly places: readonly string[];
  readonly series: readonly { readonly indicator: number; readonly values: readonly number[] }[];
}

const figures = read<{ views: { id: string; figures: Figure[] }[] }>(
  'content',
  'RO.json',
).views.find((v) => v.id === 'budget')!.figures;
const budget = figures[0].refs[0].datasetId;
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** The place's total and parts over the latest `years` years, as its file publishes them. */
function own(level: string, id: string, years: number) {
  const dataset = read<PlaceFile>('places', 'RO', level, `${id}.json`).datasets.find(
    (d) => d.id === budget,
  )!;
  const of = (f: Figure) =>
    sum(
      f.refs.flatMap((r) =>
        dataset.indicators.find((i) => i.id === r.indicatorId)!.values.slice(-years),
      ),
    );
  const total = of(figures[0]);
  const parts = figures
    .filter((f) => f.group === 'part')
    .map((f) => ({ label: f.label!.en, amount: of(f), share: (100 * of(f)) / total }))
    .sort((a, b) => b.share - a.share);
  return { total, parts, years: dataset.periods.slice(-years) };
}

test('a village’s budget is split into parts of a hundred, without another request', async ({
  page,
}) => {
  const village = published.entity('lau', 'Biertan');
  const { total, parts, years } = own('lau', village.id, 3);
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.goto(`places/${village.id}?tab=public-money`);
  const card = page.getByTestId('place-budget');
  await expect(card.getByTestId('budget-intro')).toContainText(
    `${years[0]}, ${years[1]} and ${years[2]}`,
  );
  const first = card.getByTestId('budget-part').first();
  await expect(first).toContainText(parts[0].label);
  await expect(first).toContainText(`${formatted(parts[0].share, 0)} lei`);
  await expect(first).toContainText(`${formatted(parts[0].amount, 0)} lei`);
  await expect(card.getByTestId('budget-total')).toContainText(`${formatted(total, 0)} lei`);
  expect(asked.filter((url) => url.includes(`datasets/${budget}/`))).toEqual([]);
  await audit(page);
});

test('the comparison takes places of similar size and shows one year on both sides', async ({
  page,
}) => {
  const village = published.entity('lau', 'Biertan');
  const { parts, years } = own('lau', village.id, 1);
  const people = figures.find((f) => f.group === 'population')!.refs[0];
  const popYear = read<PlaceFile>('places', 'RO', 'lau', `${village.id}.json`)
    .datasets.find((d) => d.id === people.datasetId)!
    .periods.at(-1)!;
  const table = (dataset: string, year: string) => {
    const file = read<YearFile>('datasets', dataset, 'years', `${year}.json`);
    return (indicator: string) => {
      const values = file.series.find((s) => file.indicators[s.indicator] === indicator)!.values;
      return new Map(file.places.map((p, i) => [p, values[i]]));
    };
  };
  const residents = table(people.datasetId, popYear)(people.indicatorId);
  const here = residents.get(village.id)!;
  const inside = (f: Figure, n: number) => n >= (f.from ?? 0) && n <= (f.to ?? Infinity);
  const size = figures.find((f) => f.group === 'size' && inside(f, here))!;
  const others = published
    .entities()
    .filter((e) => e.level === 'lau' && e.id !== village.id && inside(size, residents.get(e.id)!))
    .map((e) => e.id);
  const amounts = table(budget, years[0]);
  const together = (f: Figure) =>
    sum(f.refs.flatMap((r) => others.map((id) => amounts(r.indicatorId).get(id)!)));
  const part = figures.find((f) => f.label?.en === parts[0].label)!;
  const share = (100 * together(part)) / together(figures[0]);

  await page.goto(`places/${village.id}?tab=public-money`);
  const card = page.getByTestId('place-budget');
  await card.getByTestId('budget-compare').press('Enter');
  await expect(card.getByTestId('budget-compared')).toContainText(formatted(others.length, 0));
  await expect(card.getByTestId('budget-intro')).toContainText(`in ${years[0]} were split`);
  const first = card.getByTestId('budget-part').first();
  await expect(first).toContainText(`${formatted(parts[0].share, 0)} lei`);
  await expect(first).toContainText(`Similar places: ${formatted(share, 0)} lei`);
  await audit(page);
});

test('it fits a phone, compared or not', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`places/${published.entity('lau', 'Biertan').id}?tab=public-money`);
  const card = page.getByTestId('place-budget');
  const fits = () => card.evaluate((e) => e.scrollWidth <= e.clientWidth);
  await expect(card.getByTestId('budget-part').first()).toBeVisible();
  expect(await fits()).toBe(true);
  const button = card.getByTestId('budget-compare');
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await button.click();
  await expect(card.getByTestId('budget-compared')).toBeVisible();
  expect(await fits()).toBe(true);
});
