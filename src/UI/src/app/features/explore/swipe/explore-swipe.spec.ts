import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEchartsCore } from 'ngx-echarts';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { ChoroplethMapComponent } from '../../../shared/map/choropleth-map/choropleth-map.component';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { SmallGroupAtStart } from '../../../testing/small-group-data';
import { ExploreComponent } from '../explore.component';
import { ExploreSelection } from '../explore-selection.service';
import { ExploreShown } from '../explore-shown.service';
import { ExploreValues } from '../explore-values.service';
import { ExploreSwipe } from './explore-swipe.service';

/** Testland with population for three years, and income and two sensitive indicators for the latest one. */
function swipeCatalog() {
  const indicator = (id: string, name: string) => ({
    id,
    name,
    unit: 'persons',
    aggregation: 'sum' as const,
    decimals: 0,
    derivedLevels: [],
  });
  const catalog = testCatalog([
    testDataset({ periods: ['2022', '2023', '2024'] }),
    testDataset({
      id: 'xx-income',
      title: 'Income',
      sourceIds: ['src2'],
      periods: ['2024'],
      indicators: [
        {
          ...indicator('income', 'Income'),
          unit: 'EUR',
          aggregation: 'none',
          direction: 'higher-is-better',
        },
      ],
    }),
    testDataset({
      id: 'xx-crime',
      title: 'Crime',
      periods: ['2024'],
      indicators: [{ ...indicator('crime', 'Convictions'), sensitivity: 'justice' }],
    }),
    testDataset({
      id: 'xx-language',
      title: 'Mother tongue',
      periods: ['2024'],
      indicators: [{ ...indicator('speakers', 'Speakers'), sensitivity: 'identity' }],
    }),
  ]);
  return {
    ...catalog,
    sources: [
      ...catalog.sources,
      {
        ...catalog.sources[0],
        id: 'src2',
        name: 'Income office',
        attribution: 'Source: Income office',
      },
    ],
  };
}

class SwipeData extends FakeDataSource {
  constructor() {
    super(swipeCatalog());
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const rows: Record<string, ObservationsArtifact['rows']> = {
      'xx-population': [
        ['population', 'XX', '2024', 300],
        ['population', 'XX1', '2024', 100],
        ['population', 'XX2', '2024', 200],
        ['population', 'XX', '2023', 280],
        ['population', 'XX1', '2023', 95],
        ['population', 'XX2', '2023', 185],
        ['population', 'XX', '2022', 250],
        ['population', 'XX1', '2022', 80],
        ['population', 'XX2', '2022', 170],
      ],
      'xx-income': [
        ['income', 'XX', '2024', 900],
        ['income', 'XX1', '2024', 1000],
        ['income', 'XX2', '2024', 800],
      ],
      'xx-crime': [['crime', 'XX1', '2024', 5]],
      'xx-language': [['speakers', 'XX1', '2024', 7]],
    };
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: rows[datasetId] ?? [],
    });
  }
}

async function open(url: string, source: LocatrixDataSource = new SwipeData()) {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      // The selected place's trend chart is never drawn here.
      provideEchartsCore({ echarts: () => new Promise<never>(() => undefined) }),
      provideRouter(
        [{ path: 'explore', component: ExploreComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, ExploreComponent);
  const stable = async () => {
    for (let i = 0; i < 3; i++) {
      harness.detectChanges();
      await harness.fixture.whenStable();
    }
  };
  await stable();
  const maps = () =>
    harness.fixture.debugElement
      .queryAll(By.directive(ChoroplethMapComponent))
      .map((d) => d.componentInstance as ChoroplethMapComponent);
  return {
    el: harness.routeNativeElement as HTMLElement,
    stable,
    maps,
    swipe: () => harness.routeDebugElement!.injector.get(ExploreSwipe),
    service: <T>(type: Type<T>) => harness.routeDebugElement!.injector.get(type),
    url: () => TestBed.inject(Router).url,
  };
}

const base = '/explore?dataset=xx-population&indicator=population&level=nuts3&period=2024';

describe('Explore swipe map (ADR-0080)', () => {
  it('leaves old links and the map as they were while not comparing', async () => {
    const { el, maps, url } = await open(base);
    expect(maps().length).toBe(1);
    expect(maps()[0].showLegend()).toBe(true);
    expect(el.querySelector('lx-explore-swipe-bar')).toBeNull();
    expect(url()).toBe(base);
  });

  it('compares an earlier period on one colour scale, linked cameras, and keeps it in the link', async () => {
    const { el, maps, url } = await open(`${base}&swipe=2022&split=30`);
    const [main, left] = maps();
    expect(maps().length).toBe(2);
    expect(left.cameraPartner()).toBe(main);
    expect(left.controlsPosition()).toBe('none');
    expect(left.values().get('XX1')).toBe(80);
    expect(main.values().get('XX1')).toBe(100);
    // One scale over both periods: the same classes on both sides, spanning 80 to 200.
    expect(left.scale().classes).toEqual(main.scale().classes);
    expect(Math.min(...main.scale().classes.map((c) => c.from))).toBe(80);
    expect(main.showLegend()).toBe(false);
    expect(el.querySelectorAll('lx-explore-swipe-bar lx-map-legend').length).toBe(1);
    expect(el.querySelector('lx-explore-swipe-bar .legends')?.textContent).toContain(
      'Population, 2022 and 2024, one colour scale for both',
    );
    expect(el.querySelector('.pill.left')?.textContent).toContain('2022');
    expect(el.querySelector('.pill.right')?.textContent).toContain('2024');
    const clip = el.querySelector<HTMLElement>('lx-explore-swipe-map .clip')!;
    expect(clip.style.clipPath).toMatch(/^inset\(0(px)? 70% 0(px)? 0(px)?\)$/);
    // The map image is off while comparing, and says why.
    expect(el.querySelector('.export-note')?.textContent).toContain('Close the split map');
    expect(url()).toBe(`${base}&swipe=2022&split=30`);
  });

  it('compares the table and the panel with the average the two maps share', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    const { el, maps, service } = await open(`${base}&swipe=2022&place=XX1`);
    // The mean of 80, 170, 100 and 200, not of 2024 alone (150).
    expect(maps()[0].scale().reference?.value).toBe(137.5);
    expect(service(ExploreShown).ranking().reference?.value).toBe(137.5);
    expect(el.querySelector('lx-entity-panel .comparison')?.textContent).toContain('138 people');
    vi.unstubAllGlobals();
  });

  it('ranks on the left no change that starts at a small group', async () => {
    const { maps } = await open(
      `${base}&swipe=2023&values=change&from=2022`,
      new SmallGroupAtStart(),
    );
    const [main, left] = maps();
    expect([...(left.scale().smallGroups ?? [])]).toEqual(['XX1']);
    expect([...(main.scale().smallGroups ?? [])]).toEqual(['XX1']);
  });

  it('moves the divider with the keyboard slider and writes where it stands', async () => {
    const { el, stable, url } = await open(`${base}&swipe=2022`);
    const slider = el.querySelector<HTMLElement>('[role="slider"]')!;
    expect(slider.getAttribute('aria-label')).toBe('Divider between the two maps');
    expect(slider.getAttribute('aria-valuenow')).toBe('50');
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }));
    await stable();
    expect(slider.getAttribute('aria-valuenow')).toBe('61');
    expect(slider.getAttribute('aria-valuetext')).toContain('2022 on the left, 2024 on the right');
    expect(url()).toBe(`${base}&swipe=2022&split=61`);
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await stable();
    expect(url()).toBe(`${base}&swipe=2022&split=0`);
  });

  it('turns on with the earliest period from the toolbar, and off again with the second map gone', async () => {
    const { el, stable, maps, url } = await open(base);
    const compare = el.querySelector<HTMLButtonElement>('.map-footer button.compare')!;
    expect(compare.getAttribute('aria-pressed')).toBe('false');
    compare.click();
    await stable();
    expect(compare.getAttribute('aria-pressed')).toBe('true');
    expect(maps().length).toBe(2);
    expect(url()).toBe(`${base}&swipe=2022`);
    el.querySelector<HTMLButtonElement>('lx-explore-swipe-bar button.stop')!.click();
    await stable();
    expect(maps().length).toBe(1);
    expect(url()).toBe(base);
  });

  it('counts both periods in the one legend and lights the entry pointed at on both maps', async () => {
    const { el, maps, stable } = await open(`${base}&swipe=2022`);
    const legend = el.querySelector('lx-explore-swipe-bar lx-map-legend')!;
    expect(legend.querySelectorAll('lx-distribution-strip').length).toBe(2);
    const top = [...legend.querySelectorAll('[data-legend-item]')].find((li) =>
      li.textContent?.includes('200'),
    )!;
    top.dispatchEvent(new MouseEvent('mouseenter'));
    await stable();
    const counts = [...legend.querySelectorAll('[data-legend-count]')].map((p) =>
      p.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(counts.length).toBe(2);
    expect(counts[0]).toMatch(/^2022: /);
    expect(counts[1]).toBe('2024: 1 place here');
    expect(maps().map((m) => m.highlight()?.kind)).toEqual(['class', 'class']);
  });

  it('holds its left side and its colours still while the right side plays', async () => {
    const { maps, stable, service, url } = await open(`${base}&swipe=2022`);
    const { scaleRange } = service(ExploreValues);
    const { selectedPeriod } = service(ExploreSelection);
    const reference = { value: 300, label: 'Testland in 2024' };
    scaleRange.set({
      values: [80, 170, 95, 185, 100, 200],
      reference,
      from: '2022',
      to: '2024',
      label: '',
    });
    const seen = new Set<string>();
    for (const period of ['2022', '2023', '2024']) {
      selectedPeriod.set(period);
      await stable();
      const [main, left] = maps();
      expect(maps().length).toBe(2);
      expect(left.values().get('XX1')).toBe(80);
      for (const map of [main, left]) {
        seen.add(JSON.stringify([map.scale().classes, map.scale().reference?.value]));
      }
      // A link to the left side's own period could not reopen the comparison.
      expect(url().includes('swipe=')).toBe(period !== '2022');
    }
    expect(seen.size).toBe(1);
  });

  it('widens a play’s colours by a left period that is not played', async () => {
    const { maps, stable, service } = await open(`${base}&swipe=2022`);
    service(ExploreValues).scaleRange.set({
      values: [95, 185, 100, 200],
      reference: { value: 300, label: 'Testland in 2024' },
      from: '2023',
      to: '2024',
      label: '',
    });
    await stable();
    expect(
      Math.min(
        ...maps()[1]
          .scale()
          .classes.map((c) => c.from),
      ),
    ).toBe(80);
  });

  it('returns focus to the Compare button when the comparison ends', async () => {
    const { el, stable } = await open(`${base}&swipe=2022`);
    const stop = el.querySelector<HTMLButtonElement>('lx-explore-swipe-bar button.stop')!;
    stop.focus();
    stop.click();
    await stable();
    expect(document.activeElement).toBe(el.querySelector('.map-footer button.compare'));
  });

  it('ends the right label before the map’s buttons', async () => {
    const { el } = await open(`${base}&swipe=2022&split=75`);
    expect(
      el.querySelector<HTMLElement>('.pill.right')!.style.getPropertyValue('--lx-pill-room'),
    ).toBe('calc(25% - 60px)');
  });

  it('compares another indicator of the period with its own scale, legend and sources', async () => {
    const { el, maps, url } = await open(`${base}&swipe=xx-income.income`);
    const [main, left] = maps();
    expect(left.values().get('XX1')).toBe(1000);
    expect(left.direction()).toBe('higher-is-better');
    expect(left.scale().classes).not.toEqual(main.scale().classes);
    const legends = el.querySelectorAll('lx-explore-swipe-bar lx-map-legend');
    expect(legends.length).toBe(2);
    expect(legends[0].textContent).toContain('Income, 2024');
    expect(el.querySelector('.pill.left')?.textContent).toContain('Income');
    expect(el.querySelector('.map-footer lx-source-attribution')?.textContent).toContain(
      'Income office',
    );
    expect(url()).toBe(`${base}&swipe=xx-income.income`);
  });

  it('never offers a pair the traits forbid, and says so for a link that asks for one', async () => {
    const language = '/explore?dataset=xx-language&indicator=speakers&level=nuts3&period=2024';
    const { el, maps, swipe, url } = await open(`${language}&swipe=xx-crime.crime`);
    const offered = swipe()
      .indicatorGroups()
      .flatMap((g) => g.items.map((i) => i.value));
    expect(offered).toContain('xx-income/income');
    expect(offered).not.toContain('xx-crime/crime');
    expect(maps().length).toBe(1);
    expect(el.querySelector('lx-link-notice')?.textContent).toContain(
      '“xx-crime.crime” cannot be compared with Speakers on this map.',
    );
    expect(url()).toBe(language);
  });

  it('compares with the earliest period when the link names one it cannot use, and says so', async () => {
    const { el, url } = await open(`${base}&swipe=1999`);
    expect(el.querySelector('lx-link-notice')?.textContent).toContain(
      'Population has no period “1999” before 2024; comparing with 2022.',
    );
    expect(url()).toBe(`${base}&swipe=2022`);
  });
});
