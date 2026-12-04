import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Download } from '@playwright/test';
import { expect, published, test } from './fixtures';

// The dataset page's JSON download on /en/ reuses the credits the published observations file carries (ADR-0025,
// 2026-12-04 amendment: `downloadCredits`), so a download and the file say the same. Expected values are read from
// the built data, never typed in.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

interface Credited {
  attribution?: string;
  licence?: unknown;
  sources?: unknown[];
  contents?: unknown[];
  disclaimer?: string;
}

interface Entry {
  id: string;
  observationsPath: string;
  observationCount: number;
  licence?: unknown;
}

const datasets = (published.catalog().datasets as unknown as Entry[])
  .filter((d) => d.observationCount > 0)
  .sort((a, b) => a.observationCount - b.observationCount);

/** The published observations file of a dataset (one file, not a per-year manifest). */
function observationsFile(d: Entry): Credited & { parts?: unknown } {
  return JSON.parse(readFileSync(join(DATA_DIR, d.observationsPath), 'utf8')) as Credited & {
    parts?: unknown;
  };
}

async function json(download: Download): Promise<Credited & { datasetId?: string }> {
  const stream = await download.createReadStream();
  const text = await new Promise<string>((resolve, reject) => {
    let data = '';
    stream.on('data', (chunk) => (data += String(chunk)));
    stream.on('end', () => resolve(data));
    stream.on('error', reject);
  });
  return JSON.parse(text) as Credited & { datasetId?: string };
}

// The smallest dataset with each source's licence, and the smallest with its own licence (ODbL), each in one file.
const cases = [
  datasets.find((d) => !d.licence && !observationsFile(d).parts),
  datasets.find((d) => d.licence && !observationsFile(d).parts),
].filter((d): d is Entry => !!d);

test('has published datasets to download, with and without their own licence', () => {
  expect(cases).toHaveLength(2);
});

for (const dataset of cases) {
  test(`the /en/ JSON download of ${dataset.id} keeps the published file's credits`, async ({
    page,
  }) => {
    const file = observationsFile(dataset);
    expect(typeof file.attribution).toBe('string');
    expect(file.sources?.length).toBeGreaterThan(0);

    await page.goto(`datasets/${dataset.id}`);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'JSON', exact: true }).click();
    const downloaded = await json(await download);

    expect(downloaded.datasetId).toBe(dataset.id);
    expect(downloaded.attribution).toBe(file.attribution);
    expect(downloaded.sources).toEqual(file.sources);
    expect(downloaded.disclaimer).toBe(file.disclaimer);
    expect(downloaded.contents).toEqual(file.contents);
    expect(downloaded.licence).toEqual(file.licence);
  });
}
