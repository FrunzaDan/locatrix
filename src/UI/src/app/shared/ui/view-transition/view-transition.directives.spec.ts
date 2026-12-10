import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, RouterLink } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NAME_ATTRIBUTE } from './view-transition';
import {
  MorphLinkDirective,
  PageTitleDirective,
  SamePageMorphDirective,
} from './view-transition.directives';
import { ViewTransitionService } from './view-transition.service';

class FakeService {
  readonly returning = signal<string | null>(null);
  readonly incoming = signal<string | null>(null);
  readonly markSource = vi.fn();
  readonly claim = vi.fn(() => true);
  readonly forget = vi.fn();
  readonly registerSamePage = vi.fn();
}

@Component({
  imports: [RouterLink, MorphLinkDirective, SamePageMorphDirective],
  template: `
    @for (id of ids(); track id) {
      <a class="plain" [routerLink]="['/places', id]" lxMorph>{{ id }}</a>
    }
    <a class="card" [routerLink]="['/datasets', 'd1']" [queryParams]="{ tab: 'map' }" lxMorph="h2"
      ><h2>Title</h2>
      <p>Text</p></a
    >
    <a class="away" [routerLink]="['/places', 'A']" target="_blank" lxMorph>A</a>
    <div class="map" lxSamePageMorph="place-map"></div>
  `,
})
class Host {
  readonly ids = signal(['A', 'B']);
}

const click = (el: Element, init: MouseEventInit = {}) =>
  el.dispatchEvent(
    new MouseEvent('click', { button: 0, bubbles: true, cancelable: true, ...init }),
  );

describe('MorphLinkDirective and SamePageMorphDirective', () => {
  let service: FakeService;
  let root: HTMLElement;

  beforeEach(() => {
    service = new FakeService();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ViewTransitionService, useValue: service },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    root = fixture.nativeElement;
    // jsdom cannot open another document: keep the links' own default action from running.
    root.addEventListener('click', (e) => e.preventDefault());
    TestBed.tick();
  });

  it('names the pressed link for the page it opens, its part when asked', () => {
    const [a] = Array.from(root.querySelectorAll<HTMLElement>('a.plain'));
    click(a);
    expect(service.markSource).toHaveBeenCalledWith(a, 'lx-title-places-A');
    click(root.querySelector('a.card')!);
    // The query is not part of the page: the dataset's title, whatever tab opens.
    expect(service.markSource).toHaveBeenLastCalledWith(
      root.querySelector('a.card h2'),
      'lx-title-datasets-d1',
    );
  });

  it('names nothing for a click that opens another tab or window', () => {
    const [a] = Array.from(root.querySelectorAll<HTMLElement>('a.plain'));
    click(a, { metaKey: true });
    click(a, { button: 1 });
    click(root.querySelector('a.away')!);
    expect(service.markSource).not.toHaveBeenCalled();
  });

  it('lets the links leading back to the page left claim its name, the service keeping one', () => {
    service.returning.set('lx-title-places-B');
    TestBed.tick();
    const b = root.querySelectorAll<HTMLElement>('a.plain')[1];
    // Only "B" asks: the other links lead elsewhere.
    expect(service.claim).toHaveBeenCalledTimes(1);
    expect(service.claim).toHaveBeenCalledWith(b, 'lx-title-places-B');
  });

  it('registers the same-page element by role', () => {
    expect(service.registerSamePage).toHaveBeenCalledWith(
      root.querySelector('.map'),
      'lx-same-place-map',
    );
  });
});

@Component({
  imports: [PageTitleDirective],
  template: `<h1 lxPageTitle>Place</h1>`,
})
class Page {}

describe('PageTitleDirective', () => {
  it('names the title for the page’s path, and follows a new parameter on the same page', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'places/:id', component: Page }])],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/places/RO_1?tab=map');
    const h1 = harness.routeNativeElement!.querySelector('h1')!;
    expect(h1.getAttribute(NAME_ATTRIBUTE)).toBe('lx-title-places-RO_1');
    await harness.navigateByUrl('/places/RO_2');
    // The router reuses the page: the same heading, named for the new place.
    expect(harness.routeNativeElement!.querySelector('h1')).toBe(h1);
    expect(h1.getAttribute(NAME_ATTRIBUTE)).toBe('lx-title-places-RO_2');
  });

  it('stays unnamed without a router', () => {
    const fixture = TestBed.createComponent(Page);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').hasAttribute(NAME_ATTRIBUTE)).toBe(false);
  });
});
