import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LANGUAGE_STORAGE_KEY } from '../../constants/languages.constants';
import { provideFakeData } from '../../testing/fake-data-source';
import { ShellComponent } from './shell.component';
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from '../../services/theme.service';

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

  it('offers a System / Light / Dark switch that says the current choice and remembers a new one', async () => {
    localStorage.removeItem(THEME_STORAGE_KEY);
    const el = await render();
    const group = el.querySelector<HTMLElement>('.theme-switch')!;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Colour theme');
    const buttons = [...group.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Theme as on this device',
      'Light theme',
      'Dark theme',
    ]);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);

    buttons[2].click();
    TestBed.tick();
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark');
    localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.removeAttribute(THEME_ATTRIBUTE);
    el.remove();
  });
});
