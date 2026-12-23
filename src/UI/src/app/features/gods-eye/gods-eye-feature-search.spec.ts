import { map, Observable, throwError } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { SearchIndexArtifact } from '../../interfaces/search-index';
import { OverlayDataSource } from '../../testing/gods-eye-overlay-data';
import { openGodsEye, TwoLevelDataSource } from '../../testing/gods-eye-page';
import { measuredPlaces } from './command/command-match';
import { GodsEyePlace } from './gods-eye-place.service';

// God's Eye's search of overlay features (ADR-0075): loaded on the first text, listed after the places, chosen to
// switch the layer on, select the feature and frame it.

/** Testland's two overlays with the test search index named in the catalog; counts the index requests. */
class SearchIndexDataSource extends OverlayDataSource {
  requested = 0;

  constructor(private readonly fails = false) {
    super();
  }

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((c) => ({
        ...c,
        countries: c.countries.map((k) => ({ ...k, searchIndex: 'search/XX/features.json' })),
      })),
    );
  }

  override searchIndex(countryCode: string): Observable<SearchIndexArtifact> {
    this.requested++;
    return this.fails ? throwError(() => new Error('offline')) : super.searchIndex(countryCode);
  }
}

describe("God's Eye place search", () => {
  it('knows a town by its name without its kind, so distances start there before its county', async () => {
    const source = new TwoLevelDataSource();
    const geography = source.geography.bind(source);
    source.geography = (country) =>
      geography(country).pipe(
        map((g) => ({
          ...g,
          entities: g.entities.map((e) =>
            e.id === 'XX_11' ? { ...e, name: 'Townland North', kind: 'town' } : e,
          ),
        })),
      );
    const { state } = await openGodsEye('/gods-eye', source);
    const found = state(GodsEyePlace).searchPlaces('north');
    expect(found.map((p) => [p.name, p.town])).toEqual([
      ['North', undefined],
      ['Townland North', 'north'],
    ]);
    expect(measuredPlaces(found).map((p) => p.label)).toEqual(['Townland North', 'North (region)']);
  });
});

describe("God's Eye feature search", () => {
  const type = async (el: HTMLElement, stable: () => Promise<void>, text: string) => {
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = text;
    input.dispatchEvent(new Event('focusin'));
    input.dispatchEvent(new Event('input'));
    await stable();
  };
  const options = () => [...document.querySelectorAll<HTMLElement>('mat-option')];

  it('loads the index only once something is typed, then lists features after the places', async () => {
    const source = new SearchIndexDataSource();
    const { el, stable } = await openGodsEye('/gods-eye', source);
    expect(source.requested).toBe(0);

    await type(el, stable, 'val');
    await type(el, stable, 'vall');
    await type(el, stable, 'val');

    expect(source.requested).toBe(1);
    const text = options().map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
    expect(text).toEqual([
      'Valley Weather stations · South',
      'Valea Mare Earthquakes',
      'M 4.4 - Vâlcele Earthquakes · North',
      'M 4.1 - Intervale Earthquakes',
    ]);
    expect(options()[0].getAttribute('role')).toBe('option');
    expect(options()[0].querySelector('lx-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('lists places before features', async () => {
    const { el, stable } = await openGodsEye('/gods-eye', new SearchIndexDataSource());
    await type(el, stable, 'o');

    const text = options().map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
    expect(text).toHaveLength(3);
    expect(text[0]).toContain('North');
    expect(text[1]).toContain('South');
    expect(text[2]).toBe('Hilltop Weather stations');
  });

  it('switches the layer on, selects the feature and frames it when one is chosen', async () => {
    const { el, router, map, stable } = await openGodsEye('/gods-eye', new SearchIndexDataSource());
    const fit = vi.spyOn(map(), 'fitBox').mockReturnValue(true);
    await type(el, stable, 'valley');
    options()[0].click();
    await stable();
    await stable();

    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.get('overlays')).toBe('xx-stations');
    expect(params.get('feature')).toBe('xx-stations/s2');
    expect(fit).toHaveBeenCalledWith([0.6, 0.3, 0.6, 0.3], expect.anything(), 12, 12);
    const card = el.querySelector<HTMLElement>('[aria-label="Map feature details"]')!;
    expect(card.querySelector('h2')?.textContent).toContain('Valley');
    expect(el.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe('');
  });

  it('keeps a layer already on and selects the feature in it', async () => {
    const { el, router, stable } = await openGodsEye(
      '/gods-eye?overlays=xx-quakes,xx-stations',
      new SearchIndexDataSource(),
    );
    await type(el, stable, 'hilltop');
    options()[0].click();
    await stable();

    const params = router.parseUrl(router.url).queryParamMap;
    expect(params.get('overlays')).toBe('xx-quakes,xx-stations');
    expect(params.get('feature')).toBe('xx-stations/s1');
  });

  it('says when the features cannot be loaded and still finds places', async () => {
    const { el, stable } = await openGodsEye('/gods-eye', new SearchIndexDataSource(true));
    await type(el, stable, 'south');

    const text = options().map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
    expect(text[0]).toContain('South');
    expect(text.at(-1)).toContain('could not be loaded');
    expect(options().at(-1)?.getAttribute('aria-disabled')).toBe('true');
  });

  it('offers the feature search to other callers (the command box)', async () => {
    const { el, stable, state } = await openGodsEye('/gods-eye', new SearchIndexDataSource());
    const place = state(GodsEyePlace);
    expect(place.searchFeatures('valley')).toEqual([]);

    place.loadFeatureIndex();
    await stable();

    expect(place.searchFeatures('valley').map((f) => [f.layerId, f.id, f.icon])).toEqual([
      ['xx-stations', 's2', 'forest'],
    ]);
    expect(el).toBeTruthy();
  });

  it('asks for nothing where the catalog names no index', async () => {
    const source = new OverlayDataSource();
    const spy = vi.spyOn(source, 'searchIndex');
    const { el, stable } = await openGodsEye('/gods-eye', source);
    await type(el, stable, 'valley');

    expect(spy).not.toHaveBeenCalled();
    expect(options()).toEqual([]);
  });
});
