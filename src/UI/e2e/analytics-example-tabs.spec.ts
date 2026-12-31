import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, param, test } from './fixtures';

// The example questions of Neighbours, Stand-outs and Relations (ADR-0145: optional members of the published
// `content/<CC>.examples.<language>.json`). Every one must open on the published data exactly as written: its indicator
// and level kept (no link notice), results drawn, "What to look for" shown and its card marked. A link without the
// tab's keys opens Neighbours and Stand-outs on the first one.

interface PublishedExample {
  id: string;
  title: string;
  indicator: { datasetId: string; indicatorId: string };
  level: string;
  mode?: 'with' | 'explain';
  others?: { datasetId: string; indicatorId: string }[];
}

const published = JSON.parse(
  readFileSync(
    join(
      __dirname,
      '..',
      'dist',
      'locatrix-web',
      'browser',
      'data',
      'content',
      'RO.examples.en.json',
    ),
    'utf8',
  ),
) as Record<string, PublishedExample[] | undefined>;

const TABS = [
  {
    tab: 'clusters',
    level: 'cllevel',
    results: '.stats',
    main: () => 'clind',
    opensFirst: true,
  },
  {
    tab: 'standouts',
    level: 'solevel',
    results: '[data-testid="standouts-chips"]',
    main: () => 'soind',
    opensFirst: true,
  },
  {
    tab: 'relations',
    level: 'rlevel',
    results: 'lx-relations-with table, lx-relations-explain table',
    main: (e: PublishedExample) => (e.mode === 'explain' ? 'ry' : 'rind'),
    opensFirst: false,
  },
];

const key = (i: { datasetId: string; indicatorId: string }) => `${i.datasetId}/${i.indicatorId}`;

for (const { tab, level, results, main, opensFirst } of TABS) {
  test(`every ${tab} example opens on the published data as written`, async ({ page }) => {
    test.setTimeout(120_000);
    const examples = published[tab] ?? [];
    expect(examples.length, `published ${tab} examples`).toBeGreaterThan(0);
    await page.goto(`analytics?tab=${tab}`);
    const panel = page.locator(`lx-${tab}-panel`);
    const cards = panel.locator('lx-example-gallery a.example');
    await expect(cards).toHaveCount(examples.length, { timeout: 20_000 });
    const current = panel.locator('a.example[aria-current="true"]');
    if (opensFirst) {
      await expect(current).toHaveAttribute('data-example', examples[0].id);
      await expect.poll(() => param(page, main(examples[0]))).toBe(key(examples[0].indicator));
    } else {
      await expect(current).toHaveCount(0);
    }
    const links = await cards.evaluateAll((all) =>
      all.map((a) => ({
        id: (a as HTMLAnchorElement).dataset['example'] ?? '',
        search: new URL((a as HTMLAnchorElement).href).search,
      })),
    );
    expect(links.map((l) => l.id)).toEqual(examples.map((e) => e.id));

    for (const [i, example] of examples.entries()) {
      await page.goto(`analytics${links[i].search}`);
      const note = panel.locator('.look-for');
      await expect(note, example.id).toContainText(example.title, { timeout: 20_000 });
      await expect(note).toContainText('What to look for');
      await expect(panel.locator(results).first(), example.id).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
      await expect(current).toHaveAttribute('data-example', example.id);
      expect(param(page, main(example)), example.id).toBe(key(example.indicator));
      expect(param(page, level), example.id).toBe(example.level);
      if (example.others) {
        expect(param(page, 'rx'), example.id).toBe(example.others.map(key).join(','));
      }
    }
    await audit(page);
  });

  test(`the ${tab} examples by keyboard on a phone: Enter opens one and closes the list, Escape closes it`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const examples = published[tab] ?? [];
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`analytics?tab=${tab}`);
    const panel = page.locator(`lx-${tab}-panel`);
    const list = panel.locator('lx-example-gallery details');
    const cards = list.locator('a.example');
    await expect(cards).toHaveCount(examples.length, { timeout: 20_000 });
    await expect(list).toHaveAttribute('open');
    const last = examples[examples.length - 1];
    await cards.last().focus();
    await page.keyboard.press('Enter');
    await expect(list).not.toHaveAttribute('open');
    await expect(list.locator('summary')).toBeFocused();
    await expect(panel.locator('.look-for')).toContainText(last.title);
    await expect.poll(() => param(page, main(last))).toBe(key(last.indicator));

    await page.keyboard.press('Enter');
    await expect(cards).toHaveCount(examples.length);
    await expect(list.locator('a.example[aria-current="true"]')).toHaveAttribute(
      'data-example',
      last.id,
    );
    await audit(page, panel);
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(wider, 'the page does not scroll sideways').toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
    await expect(list).not.toHaveAttribute('open');
  });
}

test('the notes stay when the reader changes the level, and lead back to the example as written', async ({
  page,
}) => {
  const example = (published['clusters'] ?? []).find((e) => e.level === 'lau')!;
  await page.goto(
    `analytics?tab=clusters&clind=${key(example.indicator)}&cllevel=${example.level}`,
  );
  const panel = page.locator('lx-clusters-panel');
  const note = panel.locator('.look-for');
  await expect(note).toContainText(example.title, { timeout: 20_000 });
  // The map names the borders it draws over the municipalities.
  await expect(panel.locator('.borders')).toContainText('counties', { timeout: 20_000 });
  await expect(note.locator('.changed')).toHaveCount(0);

  await panel.getByRole('radio', { name: 'County' }).click();
  await expect.poll(() => param(page, 'cllevel')).toBe('nuts3');
  const back = note.locator('.changed a');
  await expect(back).toBeVisible({ timeout: 20_000 });
  await expect(note).toContainText(example.title);
  await expect(panel.locator('a.example[aria-current="true"]')).toHaveCount(0);
  await audit(page, note);
  await back.click();
  await expect.poll(() => param(page, 'cllevel')).toBe(example.level);
  await expect(note.locator('.changed')).toHaveCount(0);
});

test('the Stand-outs tab holds equal what the published stand-outs do', async ({ page }) => {
  const file = JSON.parse(
    readFileSync(
      join(
        __dirname,
        '..',
        'dist',
        'locatrix-web',
        'browser',
        'data',
        'standouts',
        'RO',
        'nuts3.json',
      ),
      'utf8',
    ),
  ) as { controls: unknown[] };
  await page.goto('analytics?tab=standouts&solevel=nuts3');
  const used = page.getByTestId('standouts-controls');
  await expect(used.locator('.control-chip')).toHaveCount(file.controls.length, {
    timeout: 20_000,
  });
});
