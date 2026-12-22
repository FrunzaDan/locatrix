import { Location } from '@angular/common';
import { Component, effect, inject, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { PageTitleStrategy } from './page-title-strategy';

@Component({ template: '' })
class Page {}

/** Names itself as the dataset and category pages do: once per id, not per navigation. */
@Component({ template: '' })
class NamedPage {
  readonly id = input.required<string>();
  constructor() {
    const title = inject(Title);
    effect(() => title.setTitle(`Name of ${this.id()}`));
  }
}

describe('PageTitleStrategy', () => {
  it('keeps the name through a tab, a fragment and Back, and takes the next page’s name', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'about', component: Page, title: 'About' },
            { path: ':id', component: NamedPage, title: 'Dataset' },
          ],
          withComponentInputBinding(),
        ),
        { provide: TitleStrategy, useExisting: PageTitleStrategy },
      ],
    });
    const title = TestBed.inject(Title);
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const harness = await RouterTestingHarness.create();
    const back = async (url: string) => {
      TestBed.inject(Location).back();
      await vi.waitFor(() => expect(router.url).toBe(url));
      await harness.fixture.whenStable();
    };
    for (const url of ['/a', '/a?tab=details', '/a?tab=details#notes']) {
      await harness.navigateByUrl(url);
      await harness.fixture.whenStable();
      expect(title.getTitle()).toBe('Name of a');
    }
    await back('/a?tab=details');
    expect(title.getTitle()).toBe('Name of a');
    await harness.navigateByUrl('/b');
    await harness.fixture.whenStable();
    expect(title.getTitle()).toBe('Name of b');
    await back('/a?tab=details');
    expect(title.getTitle()).toBe('Name of a');
    await harness.navigateByUrl('/about');
    expect(title.getTitle()).toBe('About');
    await back('/a?tab=details');
    expect(title.getTitle()).toBe('Name of a');
  });

  it('sets the title of a new page and keeps the name a page gave itself while only the query changes', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'datasets', component: Page, title: 'Datasets' },
          { path: 'datasets/:id', component: Page, title: 'Dataset' },
        ]),
        { provide: TitleStrategy, useExisting: PageTitleStrategy },
      ],
    });
    const title = TestBed.inject(Title);
    const harness = await RouterTestingHarness.create('/datasets/a');
    expect(title.getTitle()).toBe('Dataset');
    title.setTitle('Population');
    await harness.navigateByUrl('/datasets/a?tab=details#notes');
    expect(title.getTitle()).toBe('Population');
    await harness.navigateByUrl('/datasets/b');
    expect(title.getTitle()).toBe('Dataset');
    await harness.navigateByUrl('/datasets?q=x');
    expect(title.getTitle()).toBe('Datasets');
  });
});
