import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { BoundaryCollection } from '../../../interfaces/geography';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { fakeTimeoutsOnly, realTimers } from '../../../testing/fake-timeouts';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { OverlayDataSource } from '../../../testing/gods-eye-overlay-data';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { GodsEyeValues } from '../gods-eye-values.service';

// God's Eye's command box, page keys and coordinate search (wave A, ADR-0073).

/** Testland (box 0–1°) with overlays, three periods and two county polygons: North 0–0.4° E, South 0.6–1° E. */
class CommandDataSource extends OverlayDataSource {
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

const LAYER = '/gods-eye?layer=xx-population/population';

async function open(url = LAYER) {
  const page = await openGodsEye(url, new CommandDataSource());
  const input = () => page.el.querySelector<HTMLInputElement>('lx-gods-eye-command input');
  const lines = () =>
    [...page.el.querySelectorAll('lx-gods-eye-command [role="option"] .text')].map((o) =>
      o.textContent?.trim(),
    );
  const said = () =>
    page.el.querySelector('lx-gods-eye-command [role="status"]')?.textContent?.trim() ?? '';
  const type = async (text: string) => {
    input()!.value = text;
    input()!.dispatchEvent(new Event('input'));
    await page.stable();
  };
  const key = async (target: EventTarget, init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    await page.stable();
    return event;
  };
  return { ...page, input, lines, said, type, key };
}

describe("God's Eye command box", () => {
  beforeEach(() => {
    fakeTimeoutsOnly();
    sessionStorage.clear();
  });
  afterEach(() => {
    realTimers();
    TestBed.resetTestingModule();
  });

  it('opens on Ctrl+K with the commands listed, and Esc gives focus back', async () => {
    const box = await open();
    const button = box.el.querySelector<HTMLButtonElement>('.show-table')!;
    button.focus();
    expect(box.input()).toBeNull();

    const event = await box.key(button, { key: 'k', ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    const dialog = box.el.querySelector('lx-gods-eye-command [role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(box.input());
    expect(box.input()!.getAttribute('role')).toBe('combobox');
    expect(box.lines()[0]).toBe('go ‹place or lat, lng›');
    expect(box.lines()).toContain('help');
    expect(box.input()!.getAttribute('aria-activedescendant')).toBe('lx-command-option-0');

    await box.key(box.input()!, { key: 'Escape' });
    expect(box.input()).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('closes on Escape from its buttons too', async () => {
    const box = await open();
    await box.key(document.body, { key: 'k', ctrlKey: true });
    const close = box.el.querySelector<HTMLButtonElement>('lx-gods-eye-command header button')!;
    close.focus();
    expect((await box.key(close, { key: 'Escape' })).defaultPrevented).toBe(true);
    expect(box.input()).toBeNull();
  });

  it('opens on / outside a text field, and not while typing in one', async () => {
    const box = await open();
    const search = box.el.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.focus();
    expect((await box.key(search, { key: '/' })).defaultPrevented).toBe(false);
    expect(box.input()).toBeNull();

    await box.key(document.body, { key: '/' });
    expect(box.input()).not.toBeNull();
  });

  it('turns a layer on by a fuzzy title and says it once', async () => {
    const box = await open();
    await box.key(document.body, { key: 'k', metaKey: true });
    await box.type('layer wether');
    expect(box.lines()).toEqual(['Turn on the layer Weather stations']);
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.input()).toBeNull();
    expect(box.state(GodsEyeOverlays).activeOverlayIds()).toEqual(['xx-stations']);
    expect(box.said()).toBe('');
    vi.advanceTimersByTime(100);
    await box.stable();
    expect(box.said()).toBe('Done: Turn on the layer Weather stations');
    expect(box.router.url).toContain('overlays=xx-stations');
  });

  it('moves through the list with the arrows and picks a period', async () => {
    const box = await open();
    await box.key(document.body, { key: 'k', ctrlKey: true });
    await box.type('year');
    expect(box.lines()).toEqual(['Show 2024', 'Show 2023', 'Show 2022']);
    await box.key(box.input()!, { key: 'ArrowDown' });
    await box.key(box.input()!, { key: 'ArrowDown' });
    expect(box.input()!.getAttribute('aria-activedescendant')).toBe('lx-command-option-2');
    await box.key(box.input()!, { key: 'ArrowDown' });
    expect(box.input()!.getAttribute('aria-activedescendant')).toBe('lx-command-option-0');
    await box.key(box.input()!, { key: 'ArrowUp' });
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.state(GodsEyeValues).selectedPeriod()).toBe('2022');
  });

  it('says an unknown command, offers the closest one, and types its word when picked', async () => {
    const box = await open();
    await box.key(document.body, { key: 'k', ctrlKey: true });
    await box.type('tabel');
    expect(box.el.querySelector('#lx-command-problem')?.textContent).toContain(
      '“tabel” is not a command. Closest: “table”.',
    );
    expect(box.lines()).toEqual(['table [on|off]']);
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.input()!.value).toBe('table ');
    expect(box.lines()).toEqual(['Open the table of the map']);
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.state(GodsEyePanels).tableOpen()).toBe(true);
  });

  it('brings the layer panel back from under the table', async () => {
    const box = await open(`${LAYER}&table=1`);
    await box.key(document.body, { key: 'k', ctrlKey: true });
    await box.type('panel');
    expect(box.lines()).toEqual(['Show the layer panel']);
    await box.key(box.input()!, { key: 'Enter' });
    await box.stable();
    expect(box.el.querySelector('.table-panel')).toBeNull();
    expect(box.el.querySelector('.layers')).not.toBeNull();
  });

  it('hides the panel, and help lists every command again', async () => {
    const box = await open();
    await box.key(document.body, { key: 'k', ctrlKey: true });
    await box.type('help');
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.input()!.value).toBe('');
    expect(box.lines().length).toBeGreaterThan(5);
    await box.type('panel hide');
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.state(GodsEyePanels).panelOpen()).toBe(false);
  });

  it('goes to typed coordinates and selects the county whose polygon holds them', async () => {
    const box = await open();
    await box.key(document.body, { key: 'k', ctrlKey: true });
    await box.type('go 0.5, 0.75');
    expect(box.lines()).toEqual(['Go to 0.50000° N, 0.75000° E']);
    await box.key(box.input()!, { key: 'Enter' });
    expect(box.state(GodsEyePlace).selectedId()).toBe('XX2');
  });
});

describe("God's Eye page keys", () => {
  afterEach(() => TestBed.resetTestingModule());

  interface Keys {
    onMapKey(k: string): void;
  }

  it('lists [ ] and / with the map’s keys (T only with a timetable)', async () => {
    const { map } = await openGodsEye(LAYER, new CommandDataSource());
    const keys = map()
      .extraKeys()
      .map((k) => k.keys[0]);
    expect(keys).toEqual(['h', '[', ']', '/', 'm']);
  });

  it('steps the period with [ and ], stopping at either end', async () => {
    const { page, state, stable } = await openGodsEye(LAYER, new CommandDataSource());
    const values = state(GodsEyeValues);
    expect(values.selectedPeriod()).toBe('2024');
    (page() as unknown as Keys).onMapKey(']');
    expect(values.selectedPeriod()).toBe('2024');
    (page() as unknown as Keys).onMapKey('[');
    (page() as unknown as Keys).onMapKey('[');
    await stable();
    expect(values.selectedPeriod()).toBe('2022');
    (page() as unknown as Keys).onMapKey('[');
    expect(values.selectedPeriod()).toBe('2022');
    (page() as unknown as Keys).onMapKey(']');
    expect(values.selectedPeriod()).toBe('2023');
  });

  it('opens the command box on / from the map', async () => {
    const { page, el, stable } = await openGodsEye(LAYER, new CommandDataSource());
    (page() as unknown as Keys).onMapKey('/');
    await stable();
    expect(el.querySelector('lx-gods-eye-command input')).not.toBeNull();
  });
});

describe("God's Eye place search with coordinates", () => {
  afterEach(() => TestBed.resetTestingModule());

  async function search(text: string, url = LAYER) {
    const page = await openGodsEye(url, new CommandDataSource());
    const input = page.el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = text;
    input.dispatchEvent(new Event('focusin'));
    input.dispatchEvent(new Event('input'));
    await page.stable();
    const options = () => [...document.querySelectorAll<HTMLElement>('mat-option')];
    return { ...page, options };
  }

  it('offers one line for lat, lng and selects the place holding the point', async () => {
    const { options, state, stable } = await search('0,5 0,25');
    expect(options().map((o) => o.textContent?.trim())).toEqual(['Go to 0.50000° N, 0.25000° E']);
    options()[0].click();
    await stable();
    expect(state(GodsEyePlace).selectedId()).toBe('XX1');
  });

  it('then selects the place the map draws there, a finer level read from tiles', async () => {
    const { options, state, stable } = await search('0.5, 0.25');
    const drawn = Promise.resolve('XX1-A');
    const map = { fitBox: () => true, placeAtPosition: () => drawn };
    vi.spyOn(state(GodsEyeCamera), 'map').mockReturnValue(
      map as unknown as ReturnType<GodsEyeCamera['map']>,
    );
    options()[0].click();
    expect(state(GodsEyePlace).selectedId()).toBe('XX1');
    await drawn;
    await stable();
    expect(state(GodsEyePlace).selectedId()).toBe('XX1-A');
  });

  it('keeps what the reader selected while the camera was still moving', async () => {
    const { options, state, stable } = await search('0.5, 0.25');
    let settle: (id: string) => void = () => undefined;
    const drawn = new Promise<string>((resolve) => (settle = resolve));
    const map = { fitBox: () => true, placeAtPosition: () => drawn };
    vi.spyOn(state(GodsEyeCamera), 'map').mockReturnValue(
      map as unknown as ReturnType<GodsEyeCamera['map']>,
    );
    options()[0].click();
    state(GodsEyePlace).selectedId.set('XX2');
    settle('XX1-A');
    await drawn;
    await stable();
    expect(state(GodsEyePlace).selectedId()).toBe('XX2');
  });

  it('selects nothing where no loaded polygon holds the point', async () => {
    const { options, state, stable } = await search('geo:0.5,0.5', `${LAYER}&place=XX1`);
    expect(state(GodsEyePlace).selectedId()).toBe('XX1');
    options()[0].click();
    await stable();
    // 0.5° E lies between North (0–0.4°) and South (0.6–1°): no place, never the nearest one.
    expect(state(GodsEyePlace).selectedId()).toBeNull();
  });

  it('says a point is outside the country and does not offer to go there', async () => {
    const { options } = await search('45.75, 21.23');
    expect(options().length).toBe(1);
    expect(options()[0].textContent).toContain('Outside the map of Testland');
    expect(options()[0].getAttribute('aria-disabled')).toBe('true');
  });
});
