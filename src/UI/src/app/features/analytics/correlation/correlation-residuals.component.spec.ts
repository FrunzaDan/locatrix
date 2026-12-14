import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { Catalog, IndicatorDefinition } from '../../../interfaces/catalog';
import { GeographyArtifact } from '../../../interfaces/geography';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { readCorrelation } from './correlation-reading';
import { AnalyticsComponent } from '../analytics.component';

/**
 * Testland with three regions of eight or nine municipalities. Inside the first two regions Y falls as X rises, inside
 * the third it rises; across all municipalities it rises (a Simpson's paradox). One municipality of the third region
 * is far above the trend.
 */
const REGIONS = ['R1', 'R2', 'R3'];
const MUNICIPALITIES: { id: string; name: string; region: string; x: number; y: number }[] = [
  ...Array.from({ length: 8 }, (_, i) => ({
    id: `M1${i}`,
    name: `Ash ${i}`,
    region: 'R1',
    x: i,
    y: 20 - i,
  })),
  ...Array.from({ length: 8 }, (_, i) => ({
    id: `M2${i}`,
    name: `Birch ${i}`,
    region: 'R2',
    x: 20 + i,
    y: 40 - i,
  })),
  ...Array.from({ length: 8 }, (_, i) => ({
    id: `M3${i}`,
    name: `Cedar ${i}`,
    region: 'R3',
    x: 40 + i,
    y: 50 + i,
  })),
  { id: 'M38', name: 'Alder', region: 'R3', x: 47.5, y: 120 },
];

const base = testDataset().indicators[0];
const indicator = (id: string, extra: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  ...base,
  id,
  name: id.toUpperCase(),
  unit: 'percent',
  aggregation: 'none',
  decimals: 1,
  ...extra,
});

function catalog(lauBoundaries: boolean): Catalog {
  const c = testCatalog([
    testDataset({ id: 'xx-x', title: 'Ex', geoLevels: ['lau'], indicators: [indicator('x')] }),
    testDataset({
      id: 'xx-y',
      title: 'Why',
      geoLevels: ['lau'],
      indicators: [indicator('y', { direction: 'higher-is-better' })],
    }),
    testDataset({
      id: 'xx-z',
      title: 'Zed',
      geoLevels: ['lau'],
      indicators: [indicator('z')],
    }),
    testDataset({
      id: 'xx-s',
      title: 'Identity share',
      geoLevels: ['lau'],
      indicators: [indicator('s', { sensitivity: 'identity' })],
    }),
  ]);
  const country = c.countries[0];
  return {
    ...c,
    countries: [
      {
        ...country,
        levels: [
          ...country.levels,
          {
            id: 'lau',
            name: 'Municipality',
            plural: 'Municipalities',
            hasBoundaries: lauBoundaries,
          },
        ],
        boundaries: lauBoundaries
          ? { ...country.boundaries, lau: 'geo/XX/boundaries-lau.geojson' }
          : country.boundaries,
      },
    ],
  };
}

class ParadoxDataSource extends FakeDataSource {
  constructor(lauBoundaries = true) {
    super(catalog(lauBoundaries));
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        ...REGIONS.map((id, i) => ({
          id,
          countryCode,
          name: `Region ${i + 1}`,
          level: 'nuts3' as const,
          parentId: 'XX',
          codes: [],
        })),
        ...MUNICIPALITIES.map((m) => ({
          id: m.id,
          countryCode,
          name: m.name,
          level: 'lau' as const,
          parentId: m.region,
          codes: [],
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const id = datasetId.replace('xx-', '');
    const value = (m: (typeof MUNICIPALITIES)[number], i: number) =>
      id === 'x' ? m.x : id === 'y' ? m.y : id === 'z' ? (i * 7) % 11 : m.y + (i % 3);
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: MUNICIPALITIES.map((m, i) => [id, m.id, '2024', value(m, i)] as const),
    });
  }
}

describe('Correlation: above or below the trend and the paradox check (wave 19)', () => {
  beforeAll(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );
  afterAll(() => vi.unstubAllGlobals());

  async function open(url: string, source = new ParadoxDataSource()) {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
        provideRouter(
          [{ path: 'analytics', component: AnalyticsComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, AnalyticsComponent);
    await settle(harness);
    return harness;
  }

  async function settle(harness: RouterTestingHarness) {
    for (let i = 0; i < 3; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function openSection(harness: RouterTestingHarness): Promise<HTMLElement> {
    const el = harness.routeNativeElement as HTMLElement;
    const details = el.querySelector<HTMLDetailsElement>('lx-correlation-residuals details')!;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await settle(harness);
    return el.querySelector<HTMLElement>('lx-correlation-residuals')!;
  }

  async function csvLines(button: HTMLButtonElement): Promise<string[]> {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      button.click();
      return (await blobs[0].text()).replace('﻿', '').split('\r\n');
    } finally {
      vi.restoreAllMocks();
    }
  }

  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  /** The paradox chip as "label · value" (its two parts are separate elements). */
  const chipText = (el: HTMLElement) => {
    const chip = [...el.querySelectorAll('lx-correlation-stat')].find((c) =>
      text(c.querySelector('.label')).startsWith('Same sign'),
    );
    return chip
      ? `${text(chip.querySelector('.label'))} · ${text(chip.querySelector('.value'))}`
      : null;
  };
  const XY = '/analytics?tab=correlation&x=xx-x/x&xperiod=2024&y=xx-y/y&yperiod=2024&level=lau';

  it('counts the regions where r has the same sign and says when most go the other way', async () => {
    const harness = await open(XY);
    const el = harness.routeNativeElement as HTMLElement;
    const chip = chipText(el);
    expect(chip).toBe('Same sign in · 1 of 3 regions');
    const lines = [...el.querySelectorAll('.reading-lines li')].map(text);
    expect(lines).toContain(
      'Inside most regions the association goes the other way: r computed within each has the opposite sign in 2 of 3 regions.',
    );
    // Every region's r is in the CSV of the chart.
    const notes = (
      await csvLines(el.querySelector<HTMLButtonElement>('.table-head button')!)
    ).filter((l) => l.startsWith('#,'));
    expect(notes.some((n) => n.includes('same sign as across all places in 1 of 3'))).toBe(true);
    expect(notes.some((n) => n.includes('Region 1 (R1): n = 8; r = -1.0000'))).toBe(true);
  });

  it('draws nothing until opened, then a map, a legend in words and every place in the table', async () => {
    const harness = await open(XY);
    const section = (harness.routeNativeElement as HTMLElement).querySelector(
      'lx-correlation-residuals',
    )!;
    expect(text(section.querySelector('summary'))).toBe('Above or below the trend');
    expect(section.querySelector('table')).toBeNull();
    expect(section.querySelector('lx-choropleth-map')).toBeNull();

    await openSection(harness);
    expect(section.querySelector('lx-choropleth-map')).not.toBeNull();
    const legend = [...section.querySelectorAll('.legend li')].map(text);
    // Y has a direction (higher is better): better / worse than the trend predicts.
    expect(legend.some((l) => l.startsWith('Better than the trend predicts'))).toBe(true);
    expect(legend.some((l) => l.startsWith('Worse than the trend predicts'))).toBe(true);
    expect(legend.some((l) => /above|below/i.test(l))).toBe(false);
    const rows = section.querySelectorAll('tbody tr');
    expect(rows.length).toBe(MUNICIPALITIES.length);
    // Farthest above first: Alder.
    expect(text(rows[0].querySelector('th'))).toBe('Alder');
    expect(text(rows[0].querySelector('td:last-child'))).toMatch(/^\+\d/);
    expect(section.querySelector('lx-source-attribution')).not.toBeNull();
    // Y is a percentage, so its difference from the trend is in percentage points, never "%".
    const difference = text(rows[0].querySelector('td:nth-last-child(2)'));
    expect(difference).toMatch(/^\+[\d.]+ pp$/);
    expect(difference).not.toContain('%');

    const lines = await csvLines(section.querySelector<HTMLButtonElement>('.table-head button')!);
    expect(lines[0]).toContain('residual_sd');
    expect(lines[0]).toContain('difference [pp]');
    expect(lines[1]).toMatch(/^M38,Alder,47.5,120,/);
    const notes = lines.filter((l) => l.startsWith('#,')).join('\n');
    expect(notes).toContain('Trend line (least squares, as drawn on the chart)');
    expect(notes).toContain('These are places, not people');
    expect(notes).toContain('Dataset “Why” (xx-y)');
    expect(notes).toContain('Dataset “Ex” (xx-x)');
  });

  it('says only above and below the trend when Y has no direction', async () => {
    const harness = await open(
      '/analytics?tab=correlation&x=xx-x/x&xperiod=2024&y=xx-z/z&yperiod=2024&level=lau',
    );
    const section = await openSection(harness);
    const legend = [...section.querySelectorAll('.legend li')].map(text);
    expect(legend.some((l) => /better|worse/i.test(l))).toBe(false);
    expect(
      legend.some((l) => l.startsWith('Above the trend') || l.startsWith('Below the trend')),
    ).toBe(true);
  });

  it('for sensitive data colours and lists only the places the chart names, alphabetically', async () => {
    const harness = await open(
      '/analytics?tab=correlation&x=xx-x/x&xperiod=2024&y=xx-s/s&yperiod=2024&level=lau',
    );
    const section = await openSection(harness);
    const legend = [...section.querySelectorAll('.legend li')].map(text);
    expect(legend).toContain('Not named on the chart as far from the trend');
    expect(legend.some((l) => l.startsWith('Named on the chart, above the trend'))).toBe(true);
    // The same places the reading names (≥ 2 SD), A–Z, and no SD column.
    const reading = readCorrelation(
      MUNICIPALITIES.map((m, i) => ({ id: m.id, name: m.name, x: m.x, y: m.y + (i % 3) })),
    )!;
    const named = [...reading.above, ...reading.below].map((p) => p.name).sort();
    expect(named.length).toBeGreaterThan(0);
    const names = [...section.querySelectorAll('tbody th')].map(text);
    expect(names).toEqual(named);
    expect([...section.querySelectorAll('thead th')].map(text)).toContain('Side');
    expect([...section.querySelectorAll('thead th')].map(text)).not.toContain('SD');
  });

  it('shows only the table at a level without boundaries', async () => {
    const harness = await open(XY, new ParadoxDataSource(false));
    const section = await openSection(harness);
    expect(section.querySelector('lx-choropleth-map')).toBeNull();
    expect(text(section)).toContain('There is no map by municipality');
    expect(section.querySelectorAll('tbody tr').length).toBe(MUNICIPALITIES.length);
  });

  it('keeps the chip on the 3D tab and has no residual map there', async () => {
    const harness = await open(
      '/analytics?tab=correlation3d&x=xx-x/x&xperiod=2024&y=xx-y/y&yperiod=2024&z=xx-z/z&zperiod=2024&level=lau',
    );
    const el = harness.routeNativeElement as HTMLElement;
    expect(chipText(el)).toBe('Same sign in · 1 of 3 regions');
    expect(el.querySelector('lx-correlation-residuals')).toBeNull();
  });
});
