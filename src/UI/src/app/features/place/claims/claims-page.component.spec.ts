import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { MY_PLACES_STORAGE, MyPlacesService } from '../../../core/stores/my-places.service';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CountryContentArtifact } from '../../../interfaces/content';
import { ObservationRow, ObservationsArtifact } from '../../../interfaces/observations';
import { PlaceArtifact } from '../../../interfaces/place';
import { FakeDataSource, provideFakeData, TEST_CONTENT } from '../../../testing/fake-data-source';
import { ClaimsPageComponent } from './claims-page.component';
import { claimsFile, CLAIMS_CATALOG, CLAIMS_VIEW } from '../../../testing/test-claims';

const CATALOG = {
  ...CLAIMS_CATALOG,
  countries: CLAIMS_CATALOG.countries.map((c) => ({
    ...c,
    places: { path: 'places/XX', levels: ['nuts3' as const], contents: 'places/XX/contents.json' },
  })),
};
const FILE = claimsFile({
  'xx-people/people': { 1992: 1435, 2026: 438 },
  'xx-budget/spent': { 2025: 10 },
  'xx-births/births': { 2015: 3, 2025: 4 },
});

class ClaimsData extends FakeDataSource {
  readonly asked = new Set<string>();
  fails = false;
  constructor() {
    super(CATALOG);
  }
  override content(): Observable<CountryContentArtifact> {
    return of({ ...TEST_CONTENT, views: [CLAIMS_VIEW] });
  }
  override place(): Observable<PlaceArtifact> {
    return of(FILE);
  }
  override observations(datasetId: string): Observable<ObservationsArtifact> {
    this.asked.add(datasetId);
    const rows: ObservationRow[] = [
      ['people', 'XX1', '2026', 438],
      ['people', 'XX2', '2026', 9000],
      ['people', 'XX', '2026', 9438],
    ];
    return this.fails
      ? throwError(() => new Error('offline'))
      : of({ datasetId, version: 'test', columns: ['indicator', 'geo', 'period', 'value'], rows });
  }
}

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

async function open(
  url: string,
  setUp: (data: ClaimsData) => void = () => undefined,
  pins: readonly string[] = [],
) {
  const data = new ClaimsData();
  setUp(data);
  const copied: string[] = [];
  const clipboard = {
    works: true,
    copy: (line: string) => copied.push(line) > 0 && clipboard.works,
  };
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(CATALOG),
      provideRouter(
        [{ path: 'claims', component: ClaimsPageComponent }],
        withComponentInputBinding(),
      ),
      { provide: LocatrixDataSource, useValue: data },
      { provide: Clipboard, useValue: clipboard },
      { provide: MY_PLACES_STORAGE, useValue: null },
    ],
  });
  pins.forEach((id) => TestBed.inject(MyPlacesService).pin(id, '2026-01-01'));
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  };
  await settle();
  const el = harness.routeNativeElement as HTMLElement;
  const at = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const button = (id: string) => el.querySelector<HTMLButtonElement>(`#claim-${id}`)!;
  return { el, at, button, settle, data, copied, clipboard, router: TestBed.inject(Router) };
}

describe('ClaimsPageComponent', () => {
  it('asks for a place first', async () => {
    const { el } = await open('/claims');
    expect(text(el)).toContain('Which place is it about?');
    expect(el.querySelectorAll('[data-claim]')).toHaveLength(0);
  });

  it('says what can be checked, in the content’s own sentences, while nothing is pinned', async () => {
    const { at } = await open('/claims');
    expect(text(at('claims-examples'))).toBe(
      'You can check, for example: The population has halved · The population is growing · More old people than children',
    );
    expect(at('claims-pinned')).toBeNull();
  });

  it('offers the pinned places that have figures; one opens its claims and the offer goes', async () => {
    const { el, at, settle, router } = await open('/claims?claim=halved', undefined, ['XX', 'XX1']);
    const links = [...at('claims-pinned')!.querySelectorAll('a')];
    expect(links.map(text)).toEqual(['North']);
    expect(at('claims-examples')).toBeNull();
    links[0].click();
    await settle();
    expect(router.url).toBe('/claims?claim=halved&place=XX1');
    expect(at('claims-pinned')).toBeNull();
    expect(text(el.querySelector('h2 a'))).toBe('North');
  });

  it('opens the claim the address names, with its figures, limits and source', async () => {
    const { el, at, button } = await open('/claims?place=XX1&claim=halved');
    expect(button('halved').getAttribute('aria-expanded')).toBe('true');
    expect(text(at('claim-lead'))).toBe('By this figure, it is so');
    expect(text(at('claim-figures'))).toContain('Difference: −997 (−69.5 %).');
    expect(text(el)).toContain('Not why.');
    expect(text(el)).toContain('Addresses on paper.');
    expect(el.querySelectorAll('lx-source-chip')).toHaveLength(1);
    expect(at('claim-table')?.querySelector('a')?.getAttribute('href')).toBe(
      '/places/XX1?tab=people',
    );
  });

  it('asks for the other places’ year only when a rank is opened', async () => {
    const { at, button, settle, data, router } = await open('/claims?place=XX1&claim=halved');
    expect(data.asked.size).toBe(0);
    button('smallest').click();
    await settle();
    expect(router.url).toBe('/claims?place=XX1&claim=smallest');
    expect([...data.asked]).toEqual(['xx-people']);
    expect(text(at('claim-lead'))).toBe('By this figure, it is so');
    expect(text(at('claim-figures'))).toContain('Place 1 of 2 among the regions');
    button('smallest').click();
    await settle();
    expect(router.url).toBe('/claims?place=XX1');
    expect(at('claim-figures')).toBeNull();
  });

  it('says when the other places cannot be read, and keeps the place’s own figure', async () => {
    const { el, at } = await open('/claims?place=XX1&claim=smallest', (d) => (d.fails = true));
    expect(text(at('claim-figures'))).toBe('Registered here, 2026: 438 people.');
    expect(at('claim-lead')).toBeNull();
    expect(text(el)).toContain('there is no ranking');
  });

  it('lists what nobody publishes last, with the reason and the nearest figure', async () => {
    const { el, at } = await open('/claims?place=XX1&claim=poorest');
    expect(text([...el.querySelectorAll('h2')].at(-1))).toContain(
      'What no published figure answers',
    );
    expect(text(at('claim-lead'))).toBe('No published figure answers this');
    expect(text(el)).toContain('No income is published.');
    expect(text(at('claim-figures'))).toBe('Spending, 2025: 10 crowns.');
  });

  it('copies one line with the figures, the source and a link to this answer', async () => {
    const { at, copied, clipboard, settle, el } = await open('/claims?place=XX1&claim=halved');
    at('claim-copy')!.click();
    await settle();
    expect(copied[0]).toMatch(
      /^North\. In 1992, 1,435 people .* Source: Test office, through Clar\. http.*\/claims\?place=XX1&claim=halved#claim-halved$/,
    );
    expect(copied[0]).not.toContain('\n');
    expect(el.querySelector('textarea')).toBeNull();
    clipboard.works = false;
    at('claim-copy')!.click();
    await settle();
    expect(el.querySelector('textarea')?.value).toBe(copied[0]);
  });

  it('copies the warnings under the figures too', async () => {
    const { at, copied, settle, el } = await open('/claims?place=XX1&claim=births');
    const notes = [...el.querySelectorAll('[data-testid="claim-note"]')];
    expect(notes.length).toBeGreaterThan(0);
    at('claim-copy')!.click();
    await settle();
    notes.forEach((note) => expect(copied[0]).toContain(note.textContent?.trim()));
  });

  it('copies the nearest figure of a claim nobody can answer with the reason before it', async () => {
    const { at, copied, settle } = await open('/claims?place=XX1&claim=poorest');
    at('claim-copy')!.click();
    await settle();
    expect(copied[0]).toMatch(/^North\. No income is published\. Spending, 2025: 10 crowns\./);
  });

  it('says when it does not know the place', async () => {
    const { el } = await open('/claims?place=XX9');
    expect(text(el.querySelector('[role="alert"]'))).toContain('We do not know the place');
  });
});
