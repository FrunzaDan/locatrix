import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  provideRouter,
  Router,
  UrlSerializer,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { SingleValueUrlSerializer } from './single-value-url-serializer';

@Component({ template: '{{ places()?.trim() }}' })
class PageComponent {
  readonly places = input<string>();
}

describe('SingleValueUrlSerializer', () => {
  const read = (url: string) => new SingleValueUrlSerializer().parse(url).queryParams;

  it('reads a repeated parameter as its first value, and leaves the others as they are', () => {
    expect(read('/compare?places=a&map=x%2Fy&places=b&places=c')).toEqual({
      places: 'a',
      map: 'x/y',
    });
    expect(read('/find?q=')).toEqual({ q: '' });
    expect(read('/compare?places=a,b#top')).toEqual({ places: 'a,b' });
  });

  it('gives a page a text for a repeated parameter, and writes the address without the repeat', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'compare', component: PageComponent }], withComponentInputBinding()),
        { provide: UrlSerializer, useClass: SingleValueUrlSerializer },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/compare?places=a&places=b', PageComponent);
    expect(page.places()).toBe('a');
    expect(harness.routeNativeElement?.textContent).toBe('a');
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/compare?places=a');
    // A page that writes its own query keeps working.
    await router.navigate([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { map: 'x/y' },
      queryParamsHandling: 'merge',
    });
    expect(TestBed.inject(UrlSerializer).parse(router.url).queryParams).toEqual({
      places: 'a',
      map: 'x/y',
    });
  });

  it('is the serializer the app runs with', () => {
    expect(appConfig.providers).toContainEqual({
      provide: UrlSerializer,
      useClass: SingleValueUrlSerializer,
    });
  });
});
