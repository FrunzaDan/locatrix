import { TestBed } from '@angular/core/testing';
import { map, Observable, of, throwError } from 'rxjs';
import { Catalog, OverlayCollection } from '../../../interfaces/catalog';
import { BoundaryCollection } from '../../../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../../../interfaces/observations';
import { FakeDataSource, TEST_CONTENT, testDataset } from '../../../testing/fake-data-source';
import { fakeTimeoutsOnly, realTimers } from '../../../testing/fake-timeouts';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { FiresDataSource, OverlayDataSource } from '../../../testing/gods-eye-overlay-data';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { GodsEyeValues } from '../gods-eye-values.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { GodsEyePins } from '../pins/gods-eye-pins.service';
import { GodsEyeArea } from '../area/gods-eye-area.service';
import { withSameNames } from '../../../testing/same-names';

// The command box's analyst questions on the page (wave C, ADR-0075): answered from Testland's files, with the answer
// card, its sources and "Show on map".

/** Testland (box 0–1°): North 0–0.4° E, South 0.6–1° E; three stations; population 2022–2024. */
class AnalystDataSource extends OverlayDataSource {
  overlayRequests = 0;

  override boundaries(): Observable<BoundaryCollection> {
    const square = (id: string, name: string, x0: number) => ({
      type: 'Feature' as const,
      id,
      properties: { id, name },
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          [
            [x0, 0],
            [x0 + 0.4, 0],
            [x0 + 0.4, 1],
            [x0, 1],
            [x0, 0],
          ],
        ],
      },
    });
    return of({
      type: 'FeatureCollection',
      features: [square('XX1', 'North', 0), square('XX2', 'South', 0.6)],
    });
  }

  override overlay(overlayId: string): Observable<OverlayCollection> {
    this.overlayRequests++;
    const station = (id: string, name: string, lng: number, lat: number) => ({
      type: 'Feature' as const,
      id,
      properties: { id, name },
      geometry: { type: 'Point' as const, coordinates: [lng, lat] },
    });
    return overlayId === 'xx-stations'
      ? of({
          type: 'FeatureCollection',
          features: [
            station('s1', 'Hilltop', 0.2, 0.8),
            station('s2', 'Valley', 0.7, 0.3),
            station('s3', 'Ridge', 0.1, 0.1),
          ],
        })
      : super.overlay(overlayId);
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: ['2022', '2023', '2024'].flatMap((p, i): ObservationsArtifact['rows'] => [
        ['population', 'XX1', p, 100 + i],
        ['population', 'XX2', p, 200 + i],
      ]),
    });
  }
}

/**
 * The same stations, known to be incomplete (the content view `map-gaps`): each names its region, all three North, while
 * the population stands for what another source counts (`south`: its count there, null when its file fails).
 */
class GapsDataSource extends AnalystDataSource {
  constructor(private readonly south: number | null = 202) {
    super();
    this.contentValue = {
      ...TEST_CONTENT,
      views: [
        {
          id: 'map-gaps',
          figures: [
            {
              id: 'xx-stations',
              refs: [{ datasetId: 'xx-population', indicatorId: 'population' }],
              texts: { missing: { en: 'The office counts one there, but the map shows none.' } },
            },
          ],
          texts: {
            'xx-stations': { en: 'Volunteers map the stations.' },
            Hilltop: { en: 'No name given' },
          },
        },
      ],
    };
  }

  override overlay(overlayId: string): Observable<OverlayCollection> {
    return super.overlay(overlayId).pipe(
      map((file) => ({
        ...file,
        features: file.features.map((f) => ({
          ...f,
          properties: { ...f.properties, uat: 'XX1' },
        })),
      })),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const { south } = this;
    return south === null
      ? throwError(() => new Error('offline'))
      : super.observations(datasetId).pipe(
          map((file) => ({
            ...file,
            rows: file.rows.map((r): ObservationRow =>
              r[1] === 'XX2' && r[2] === '2024' ? [r[0], r[1], r[2], south] : r,
            ),
          })),
        );
  }
}

/** The same, with a second dataset of the same years. */
class TwoDatasets extends AnalystDataSource {
  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((c) => ({
        ...c,
        datasets: [...c.datasets, testDataset({ id: 'xx-gdp', title: 'GDP by region' })],
      })),
    );
  }
}

async function open<T extends FakeDataSource>(
  data: T,
  url = '/gods-eye?layer=xx-population/population',
) {
  const page = await openGodsEye(url, data);
  const input = () => page.el.querySelector<HTMLInputElement>('lx-gods-eye-command input');
  const lines = () =>
    [...page.el.querySelectorAll('lx-gods-eye-command [role="option"] .text')].map((o) =>
      o.textContent?.trim(),
    );
  const card = () => page.el.querySelector<HTMLElement>('lx-analyst-answer');
  const sentence = () => card()?.querySelector('.sentence')?.textContent?.trim() ?? '';
  const rows = () =>
    [...(card()?.querySelectorAll('tr') ?? [])].map((r) =>
      [...r.querySelectorAll('th, td')].map((c) => c.textContent?.trim()).filter(Boolean),
    );
  const said = () =>
    page.el.querySelector('lx-gods-eye-command [role="status"]')?.textContent?.trim() ?? '';
  const key = async (target: EventTarget, init: KeyboardEventInit) => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
    );
    await page.stable();
  };
  const ask = async (text: string) => {
    await key(document.body, { key: 'k', ctrlKey: true });
    input()!.value = text;
    input()!.dispatchEvent(new Event('input'));
    await page.stable();
    const offered = lines();
    await key(input()!, { key: 'Enter' });
    vi.advanceTimersByTime(100);
    await page.stable();
    return offered;
  };
  return { ...page, data, input, lines, card, sentence, rows, said, key, ask };
}

describe("God's Eye command box: analyst questions", () => {
  beforeEach(() => {
    fakeTimeoutsOnly();
    sessionStorage.clear();
  });
  afterEach(() => {
    realTimers();
    TestBed.resetTestingModule();
  });

  it('counts a layer’s points inside a county’s polygon, loading the layer and saying so once', async () => {
    const box = await open(new AnalystDataSource());
    const offered = await box.ask('count weather stations in north');
    expect(offered[0]).toBe('Count Weather stations in North');
    // The box stays open with the answer card under the list.
    expect(box.input()).not.toBeNull();
    expect(box.sentence()).toBe('2 points of Weather stations in North.');
    expect(box.rows()).toEqual([['North', '2']]);
    expect(box.card()!.textContent).toContain(
      'The layer Weather stations was switched on to load it.',
    );
    expect(box.card()!.textContent).toContain('Computed in the browser from Test statistics.');
    expect(box.card()!.querySelector('lx-source-chip')).not.toBeNull();
    expect(box.state(GodsEyeOverlays).activeOverlayIds()).toEqual(['xx-stations']);
    expect(box.said()).toBe('2 points of Weather stations in North.');
    // The page's own fetch of the layer switched on and the answer's share one request (the data source caches by
    // URL); asking again reads the loaded file.
    const before = box.data.overlayRequests;
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.data.overlayRequests).toBe(before);
    expect(box.card()!.textContent).not.toContain('was switched on');

    // A new text drops the answer.
    box.input()!.value = 'count';
    box.input()!.dispatchEvent(new Event('input'));
    await box.stable();
    expect(box.card()).toBeNull();
    expect(box.el.querySelector('#lx-command-problem')?.textContent).toContain(
      'Ask it as: count ‹layer› [in ‹place›|in view] [year]',
    );
  });

  it('counts a tiled layer in the year its file holds, whatever year is drawn, and no other', async () => {
    const box = await open(new FiresDataSource());
    box.state(GodsEyeViewport).box.set([0, 0, 1, 1]);
    await box.ask('count fires in view 2025');
    expect(box.sentence()).toBe('2 points of Fires in view.');
    box.state(GodsEyeOverlays).setOverlayYear('xx-fires', '2024');
    await box.stable();
    await box.ask('count fires in view 2025');
    expect(box.sentence()).toBe('2 points of Fires in view.');
    await box.ask('count fires in view 2024');
    expect(box.sentence()).toContain('cannot be counted');
  });

  it('counts in view from the box the map reports, and says when it has none yet', async () => {
    const box = await open(new AnalystDataSource());
    await box.ask('count weather stations in view');
    expect(box.sentence()).toBe('The map is not ready yet; try again in a moment.');
    expect(box.rows()).toEqual([]);

    box.state(GodsEyeViewport).box.set([0, 0, 0.5, 1]);
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.sentence()).toBe('2 points of Weather stations in view.');
  });

  it('lists the top places by an indicator and shows the first on the map', async () => {
    const box = await open(new AnalystDataSource());
    const offered = await box.ask('top 2 regions by population 2023');
    expect(offered[0]).toBe('Top 2 regions by Population, 2023');
    expect(box.sentence()).toBe(
      'The first 2 regions by Population, 2023 (rank 1 = highest): South and North.',
    );
    expect(box.rows()).toEqual([
      ['South', '201 people', 'rank 1'],
      ['North', '101 people', 'rank 2'],
    ]);
    const show = box.card()!.querySelector<HTMLButtonElement>('button.show')!;
    expect(show.textContent).toContain('Show on map');
    show.click();
    vi.advanceTimersByTime(100);
    await box.stable();
    expect(box.input()).toBeNull();
    expect(box.state(GodsEyePlace).selectedId()).toBe('XX2');
    expect(box.state(GodsEyeValues).selectedPeriod()).toBe('2023');
    expect(box.said()).toContain('Done: The first 2 regions');
  });

  it('shows the answer’s year, not the one of the other layer on the map', async () => {
    const box = await open(new TwoDatasets(), '/gods-eye?layer=xx-gdp/population&period=2022');
    expect(box.state(GodsEyeValues).selectedPeriod()).toBe('2022');
    await box.ask('top 2 regions by population 2023');
    box.card()!.querySelector<HTMLButtonElement>('button.show')!.click();
    vi.advanceTimersByTime(100);
    await box.stable();
    await box.stable();
    expect(box.state(GodsEyeLayerChoice).layerKey()).toBe('xx-population/population');
    expect(box.state(GodsEyeValues).selectedPeriod()).toBe('2023');
  });

  it('refuses to count a layer without years in another year than its data', async () => {
    const box = await open(new AnalystDataSource());
    await box.ask('count weather stations in north 2015');
    expect(box.sentence()).toMatch(/^Weather stations cannot be counted in 2015\. Its only data: /);
    expect(box.rows()).toEqual([]);
  });

  it('gives a published value without its first word, and says a missing year', async () => {
    const box = await open(new AnalystDataSource());
    await box.ask('population of south 2022');
    expect(box.sentence()).toBe('Population of South, 2022: 200 people.');
    expect(box.card()!.textContent).not.toContain('Computed in the browser');

    await box.key(box.input()!, { key: 'Escape' });
    await box.ask('population of south 2015');
    expect(box.sentence()).toBe('Population has no values in 2015; it has 2022–2024.');
  });

  it('says which of two places of the same name it answers for', async () => {
    const box = await open(withSameNames(new AnalystDataSource()));
    const offered = await box.ask('population of alba 2022');
    expect(offered).toContain('Population of Alba, East, 2022');
    expect(offered).toContain('Population of Alba, West, 2022');
    expect(box.sentence()).toMatch(/^Population of Alba, (East|West), 2022: /);

    await box.key(box.input()!, { key: 'Escape' });
    await box.ask('top 2 regions by population 2023');
    expect(box.rows().map((r) => r[0])).toEqual(['Alba, West', 'Alba, East']);
  });

  it('compares two places, the difference computed in the browser', async () => {
    const box = await open(new AnalystDataSource());
    await box.ask('compare north and south by population');
    expect(box.sentence()).toBe('Population, 2024: North 102 people, South 202 people.');
    expect(box.rows().at(-1)).toEqual(['Difference', '-100 people', 'North − South']);
  });

  it('finds the nearest point to a place’s centroid and selects it on the map', async () => {
    const box = await open(new AnalystDataSource());
    await box.ask('nearest weather station to south');
    // South's centroid (0.8° E, 0.5° N) to Valley (0.7° E, 0.3° N): about 24.9 km.
    expect(box.sentence()).toBe(
      'The nearest point of Weather stations to South (region) is Valley, 25 km in a straight line.',
    );
    expect(box.card()!.textContent).toContain(
      'Straight-line distances from the middle of the area of South (region).',
    );
    box.card()!.querySelector<HTMLButtonElement>('button.show')!.click();
    await box.stable();
    expect(box.state(GodsEyeOverlays).selectedFeature()).toEqual({
      layerId: 'xx-stations',
      featureId: 's2',
    });
  });

  it('says that a layer known to lack places may miss a nearer one, and that a count may be short', async () => {
    const box = await open(new GapsDataSource());
    // North counts 102 and holds Hilltop: the map has one there, so a distance is given, with its limit.
    const offered = await box.ask('nearest weather station to north');
    expect(offered[0]).toBe('Nearest Weather stations to North (region)');
    expect(box.sentence()).toMatch(
      /^On the map, the nearest point of Weather stations to North \(region\) is No name given, .* there may be a nearer one the map does not show\.$/,
    );
    expect(box.card()!.textContent).toContain('Volunteers map the stations.');
    await box.ask('count weather stations in south');
    expect(box.sentence()).toBe('1 point of Weather stations in South.');
    expect(box.card()!.textContent).toContain('Volunteers map the stations.');
  });

  it('gives no distance where another source counts a place the map lacks', async () => {
    const box = await open(new GapsDataSource());
    await box.ask('nearest weather station to south');
    expect(box.sentence()).toBe(
      'We cannot say which point of Weather stations is nearest to South (region). ' +
        'The office counts one there, but the map shows none.',
    );
    expect(box.card()!.textContent).not.toContain('km');
    expect(box.rows()).toEqual([['Population', '202 people', '2024']]);
    expect(box.card()!.querySelector('button.show')).toBeNull();
    expect(box.said()).toBe(box.sentence());
  });

  it('gives the distance with its limit when the other source counts none or cannot be read', async () => {
    for (const counted of [0, null]) {
      const box = await open(new GapsDataSource(counted));
      await box.ask('nearest weather station to south');
      expect(box.sentence()).toContain('On the map, the nearest point of Weather stations');
      TestBed.resetTestingModule();
    }
  });

  it('says why a question cannot be answered, with the closest names', async () => {
    const box = await open(new AnalystDataSource());
    await box.key(document.body, { key: 'k', ctrlKey: true });
    box.input()!.value = 'top 5 by populashun qq';
    box.input()!.dispatchEvent(new Event('input'));
    await box.stable();
    expect(box.lines()).toEqual([]);
    expect(box.el.querySelector('#lx-command-problem')?.textContent).toBe(
      'No indicator named “populashun qq”. Closest: “Population”.',
    );
  });

  it('runs the area and watch-list commands through their services', async () => {
    const box = await open(new AnalystDataSource());
    await box.ask('draw circle');
    expect(box.state(GodsEyeArea).tool()).toBe('circle');
    await box.ask('measure');
    expect(box.state(GodsEyeArea).tool()).toBe('measure');
    await box.ask('clear area');
    expect(box.state(GodsEyeArea).tool()).toBeNull();

    box.state(GodsEyePlace).selectedId.set('XX1');
    await box.stable();
    const offered = await box.ask('pin');
    expect(offered).toEqual(['Pin North to the watch list']);
    expect(box.state(GodsEyePins).pins()).toEqual([{ kind: 'place', id: 'XX1' }]);
    expect((await box.ask('pin'))[0]).toBe('Unpin North from the watch list');
    expect(box.state(GodsEyePins).pins()).toEqual([]);
    await box.ask('pin');
    await box.ask('pins clear');
    expect(box.state(GodsEyePins).pins()).toEqual([]);
  });
});
