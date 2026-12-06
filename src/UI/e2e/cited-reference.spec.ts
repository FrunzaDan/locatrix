import { audit } from './axe';
import { expect, mapReady, published, test } from './fixtures';

// Cited targets (ADR-0057, wave 18 A): a map whose indicator carries a cited reference is coloured against it; the
// legend names the target with its value, links the act that sets it and keeps the country's value in words. The
// indicator is the first one the published catalog gives a reference, so no dataset is named here.

interface Referenced {
  readonly dataset: string;
  readonly indicator: string;
  readonly reference: { value: number; label: string; citation: string; url: string };
}

function firstReferenced(): Referenced {
  for (const d of published.catalog().datasets) {
    for (const i of d.indicators as unknown as {
      id: string;
      reference?: Referenced['reference'];
    }[]) {
      if (i.reference) {
        return { dataset: d.id, indicator: i.id, reference: i.reference };
      }
    }
  }
  throw new Error('No indicator in the published catalog has a cited reference.');
}

test('the legend of a referenced indicator names the target and links its act', async ({
  page,
}) => {
  const { dataset, indicator, reference } = firstReferenced();
  await page.goto(`explore?dataset=${dataset}&indicator=${indicator}`);
  await mapReady(page);
  const legend = page.locator('lx-map-legend');
  await expect(legend.locator('div.reference')).toContainText(`${reference.label}:`);
  const act = legend.locator('[data-cited-reference] a');
  await expect(act).toHaveText(reference.citation);
  await expect(act).toHaveAttribute('href', reference.url);
  await expect(legend).toContainText('Shown for comparison');
  // The country's value stays in words beside the target.
  await expect(legend).toContainText('Romania:');
  await audit(page);
});
