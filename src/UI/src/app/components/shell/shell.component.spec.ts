import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LANGUAGE_STORAGE_KEY } from '../../constants/languages.constants';
import { provideFakeData } from '../../testing/fake-data-source';
import { ShellComponent } from './shell.component';

@Component({ template: '<h1>Datasets page</h1>' })
class StubPageComponent {}

describe('ShellComponent', () => {
  async function render(url = '/datasets') {
    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([{ path: 'datasets', component: StubPageComponent }]),
        ...provideFakeData(),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ShellComponent);
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
    document.body.append(fixture.nativeElement);
    return fixture.nativeElement as HTMLElement;
  }

  it('starts with a skip link that moves the focus to the page content', async () => {
    const el = await render();
    const skip = el.querySelector<HTMLAnchorElement>('a')!;
    expect(skip.textContent).toContain('Skip to main content');
    expect(skip.getAttribute('href')).toBe('#main-content');
    const main = el.querySelector<HTMLElement>('main#main-content')!;
    main.scrollIntoView = () => undefined; // not implemented by jsdom
    skip.click();
    expect(document.activeElement).toBe(main);
    el.remove();
  });

  it('marks the current page in the navigation and says whether the menu is open', async () => {
    const el = await render();
    const current = el.querySelector('nav a[aria-current="page"]');
    expect(current?.textContent).toContain('Datasets');
    expect(el.querySelectorAll('nav a[aria-current="page"]').length).toBe(1);
    const menu = el.querySelector<HTMLButtonElement>('button[aria-label="Toggle navigation"]')!;
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(menu.getAttribute('aria-controls')).toBe('main-navigation');
    el.remove();
  });

  it('links to the same page and query in the other language, named in that language', async () => {
    const el = await render('/datasets?q=gdp');
    const link = el.querySelector<HTMLAnchorElement>('header a[hreflang]')!;
    expect(link.textContent?.trim()).toBe('Română');
    expect(link.getAttribute('lang')).toBe('ro');
    expect(link.getAttribute('hreflang')).toBe('ro');
    expect(link.getAttribute('href')).toBe('/ro/datasets?q=gdp');
    el.remove();
  });

  it('remembers the chosen language for the root page', async () => {
    const el = await render();
    const link = el.querySelector<HTMLAnchorElement>('header a[hreflang]')!;
    // Keep jsdom from navigating: only the handler's effects are checked.
    link.addEventListener('click', (e) => e.preventDefault());
    link.click();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ro');
    localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    el.remove();
  });
});
