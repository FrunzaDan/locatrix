import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Location } from '@angular/common';
import { LocatrixDataSource } from '../data/data-source.service';
import { FakeDataSource, testCatalog, testOverlay } from '../../testing/fake-data-source';
import { formerIdsGuard } from './former-ids.guard';

@Component({ template: '' })
class PageComponent {}

describe('formerIdsGuard (ADR-0063)', () => {
  const base = testCatalog();
  const people = base.datasets[0].id;
  const catalog = {
    ...base,
    datasets: base.datasets.map((d, i) => (i === 0 ? { ...d, formerIds: ['old-people'] } : d)),
    overlays: [testOverlay({ id: 'xx-quakes', formerIds: ['quakes'] })],
  };

  function setUp(source: FakeDataSource) {
    TestBed.configureTestingModule({
      providers: [
        { provide: LocatrixDataSource, useValue: source },
        provideRouter([
          { path: 'map', component: PageComponent, canActivate: [formerIdsGuard] },
          {
            path: 'datasets/:id',
            component: PageComponent,
            canActivate: [formerIdsGuard],
            data: { formerIdPath: 'dataset' },
          },
        ]),
      ],
    });
    return { router: TestBed.inject(Router), location: TestBed.inject(Location) };
  }

  it('opens a link with former ids at the current ones, replacing the address', async () => {
    const { router, location } = setUp(new FakeDataSource(catalog));
    const replaced = vi.spyOn(location, 'replaceState');
    const pushed = vi.spyOn(location, 'go');

    await router.navigateByUrl('/map?overlays=quakes,xx-rivers&feature=quakes/q1&place=XX1#top');

    expect(router.url).toBe(
      '/map?overlays=xx-quakes,xx-rivers&feature=xx-quakes%2Fq1&place=XX1#top',
    );
    // Replaced, never pushed: Back does not return to the address with the former ids.
    expect(replaced).toHaveBeenCalled();
    expect(pushed).not.toHaveBeenCalled();
  });

  it("resolves a dataset page's former id in the path", async () => {
    const { router } = setUp(new FakeDataSource(catalog));

    await router.navigateByUrl('/datasets/old-people');

    expect(router.url).toBe(`/datasets/${people}`);
  });

  it('lets a link without any id through without asking for the catalog', async () => {
    const source = new FakeDataSource(catalog);
    const asked = vi.spyOn(source, 'catalog');
    const { router } = setUp(source);

    await router.navigateByUrl('/map?place=XX1&view=1,2,3');

    expect(router.url).toBe('/map?place=XX1&view=1,2,3');
    expect(asked).not.toHaveBeenCalled();
  });

  it('lets a link with current ids through unchanged', async () => {
    const source = new FakeDataSource(catalog);
    const asked = vi.spyOn(source, 'catalog');
    const { router } = setUp(source);

    await router.navigateByUrl('/map?overlays=xx-quakes&layer=none');

    expect(router.url).toBe('/map?overlays=xx-quakes&layer=none');
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('lets the link through when the catalog cannot be read', async () => {
    const { router } = setUp(new FakeDataSource(null));

    expect(await router.navigateByUrl('/map?overlays=quakes')).toBe(true);
    expect(router.url).toBe('/map?overlays=quakes');
  });
});
