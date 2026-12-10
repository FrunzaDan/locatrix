import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, formatted, openPlaceTab, param, placeTab, published, test } from './fixtures';

// Two places side by side on the place page (UX wave 4, ADR-0079 idea 5): `?vs=<id>` adds a tab right after the
// Overview with both places, a swap, Compare in Analytics, the two fingerprints and the key values of both with words
// saying which is higher; "Compare" next to each neighbour and twin opens it; another level is refused with a note
// and a picker. Expected values come from the built place files; the tests skip themselves without them.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

interface PlaceFile {
  id: string;
  neighbours: string[];
  datasets: {
    id: string;
    indicators: { id: string; latest?: { period: string; value: number } }[];
  }[];
}

function placesPath(): string | null {
  const catalog = JSON.parse(readFileSync(join(DATA_DIR, 'catalog.json'), 'utf8')) as {
    countries: { places?: { path: string } }[];
  };
  return catalog.countries[0]?.places?.path ?? null;
}

function placeFile(level: string, id: string): PlaceFile {
  return JSON.parse(
    readFileSync(join(DATA_DIR, placesPath()!, level, `${id}.json`), 'utf8'),
  ) as PlaceFile;
}

const county = () => published.entity('nuts3', 'Cluj');
const nameOf = (id: string) => published.entities().find((e) => e.id === id)!.name;
/** Cluj's first neighbour by name: the place put beside it. */
const neighbour = () =>
  placeFile('nuts3', county().id)
    .neighbours.map((id) => ({ id, name: nameOf(id) }))
    .sort((a, b) => a.name.localeCompare(b.name))[0];

/** A place's latest value of `dataset/indicator` as the page prints it; null when it has none. */
function shown(file: PlaceFile, key: string): string | null {
  const [datasetId, indicatorId] = key.split('/');
  const latest = file.datasets
    .find((d) => d.id === datasetId)
    ?.indicators.find((i) => i.id === indicatorId)?.latest;
  const indicator = published.dataset(datasetId).indicators.find((i) => i.id === indicatorId)!;
  // A categorical value prints its label (checked in traits.spec.ts).
  return latest && !indicator.categories?.length
    ? formatted(latest.value, indicator.decimals)
    : null;
}

test.beforeEach(() => {
  test.skip(
    !placesPath() || !existsSync(join(DATA_DIR, placesPath()!, 'nuts3')),
    'No place files are published',
  );
});

test('a neighbour’s Compare opens both places side by side with their published values; axe passes', async ({
  page,
}) => {
  const a = county();
  const b = neighbour();
  await page.goto(`places/${a.id}`);
  const around = await openPlaceTab(page, 'around');
  const chip = around.locator('li.neighbour', { hasText: b.name });
  await chip.getByTestId('versus-link').click();
  await expect.poll(() => param(page, 'vs')).toBe(b.id);
  expect(param(page, 'tab')).toBe('versus');

  const { link, panel } = placeTab(page, 'versus');
  await expect(link).toHaveAttribute('aria-current', 'page');
  await expect(link).toHaveText(new RegExp(`vs ${b.name}`));
  // Right after the Overview.
  await expect(page.locator('[data-testid="place-tabs"] a[data-tab]').nth(1)).toHaveAttribute(
    'data-tab',
    'versus',
  );
  await expect(panel.locator('.place .name')).toHaveText([a.name, b.name]);
  await expect(panel.getByTestId('versus-analytics')).toHaveAttribute(
    'href',
    new RegExp(`places=${a.id}%2C${b.id}|places=${a.id},${b.id}`),
  );

  // Each pair: both published values as the files hold them, and words (never a worked-out difference).
  const pairs = panel.locator('.pair');
  await expect(pairs.first()).toBeVisible();
  const fileA = placeFile('nuts3', a.id);
  const fileB = placeFile('nuts3', b.id);
  const keys = await pairs.evaluateAll((els) => els.map((el) => el.getAttribute('data-pair')!));
  for (const key of keys.slice(0, 4)) {
    const pair = panel.locator(`.pair[data-pair="${key}"]`);
    const va = shown(fileA, key);
    const vb = shown(fileB, key);
    if (va) {
      await expect(pair.locator('.side.a')).toContainText(va);
    }
    if (vb) {
      await expect(pair.locator('.side.b')).toContainText(vb);
    }
    await expect(pair.locator('.words')).not.toBeEmpty();
  }
  await expect(panel.locator('lx-versus-fingerprint .fp-row').first()).toBeVisible();
  await expect(panel.locator('lx-source-chip').first()).toBeVisible();
  await audit(page, panel);
});

test('swap puts the other place first, and × closes the tab', async ({ page }) => {
  const a = county();
  const b = neighbour();
  await page.goto(`places/${a.id}?tab=versus&vs=${b.id}`);
  const { panel } = placeTab(page, 'versus');
  await expect(panel.locator('.place .name')).toHaveText([a.name, b.name]);
  await panel.getByTestId('versus-swap').click();
  await expect(page).toHaveURL(new RegExp(`/places/${b.id}\\?tab=versus&vs=${a.id}$`));
  await expect(placeTab(page, 'versus').panel.locator('.place .name')).toHaveText([b.name, a.name]);

  // Keyboard: the close link is reachable and drops `vs` (and the tab) from the address.
  const close = placeTab(page, 'versus').panel.getByTestId('versus-close');
  await close.focus();
  await expect(close).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => param(page, 'vs')).toBeNull();
  expect(param(page, 'tab')).toBeNull();
  await expect(placeTab(page, 'versus').link).toHaveCount(0);
  await expect(placeTab(page, 'overview').link).toHaveAttribute('aria-current', 'page');
});

test('a link with only `vs` opens the tab at once; choosing the Overview keeps the tab', async ({
  page,
}) => {
  const a = county();
  const b = neighbour();
  await page.goto(`places/${a.id}?vs=${b.id}`);
  await expect.poll(() => param(page, 'tab')).toBe('versus');
  await expect(placeTab(page, 'versus').panel).toBeVisible();
  await openPlaceTab(page, 'overview');
  expect(param(page, 'vs')).toBe(b.id);
  await expect(placeTab(page, 'versus').link).toBeVisible();
});

test('another level is refused with a note; the picker finds places of the same level', async ({
  page,
}) => {
  const a = county();
  const b = neighbour();
  const municipality = published.entities().find((e) => e.level === 'lau' && e.parentId === a.id)!;
  await page.goto(`places/${a.id}?tab=versus&vs=${municipality.id}`);
  const { link, panel } = placeTab(page, 'versus');
  await expect(link).toHaveText(/Side by side/);
  await expect(panel.getByTestId('versus-refused')).toContainText(municipality.name);
  await expect(panel.getByTestId('versus-refused')).toContainText('only places of the same level');
  await panel.getByTestId('versus-picker').fill(b.name);
  const result = panel.locator('.results a', { hasText: b.name }).first();
  await expect(result).toBeVisible();
  await result.click();
  await expect.poll(() => param(page, 'vs')).toBe(b.id);
  await expect(panel.locator('.place .name')).toHaveText([a.name, b.name]);
});
