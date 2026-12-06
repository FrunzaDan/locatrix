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

  const key = (k: string, target: EventTarget = document.body) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  it('collapses to an icon rail with its button and the [ key, and remembers it', async () => {
    localStorage.removeItem('lx-nav');
    const el = await render();
    const button = el.querySelector<HTMLButtonElement>('button.rail-toggle')!;
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe('main-navigation');
    expect(button.getAttribute('aria-label')).toBe('Collapse sidebar');
    button.click();
    TestBed.tick();
    expect(el.classList.contains('rail')).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Expand sidebar');
    expect(localStorage.getItem('lx-nav')).toBe('rail');
    // Every link keeps its accessible name.
    expect(el.querySelector('nav a[aria-label="Datasets"]')).not.toBeNull();
    key('[');
    TestBed.tick();
    expect(el.classList.contains('rail')).toBe(false);
    localStorage.removeItem('lx-nav');
    el.remove();
  });

  it('ignores the shortcut keys in a text field', async () => {
    localStorage.removeItem('lx-nav');
    const el = await render();
    const field = document.createElement('input');
    el.append(field);
    key('[', field);
    TestBed.tick();
    expect(el.classList.contains('rail')).toBe(false);
    el.remove();
  });

  it('opens the shortcuts sheet with ? and closes it with Escape, returning the focus', async () => {
    const el = await render();
    const menu = el.querySelector<HTMLButtonElement>('.theme-option')!;
    menu.focus();
    key('?');
    TestBed.tick();
    await new Promise((r) => setTimeout(r, 0));
    const dialog = el.querySelector<HTMLElement>('lx-shortcuts-sheet [role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain('Go to');
    key('Escape', dialog);
    TestBed.tick();
    expect(el.querySelector('lx-shortcuts-sheet')).toBeNull();
    expect(document.activeElement).toBe(menu);
    el.remove();
  });

  it('goes to a page with g then its letter', async () => {
    const el = await render();
    const router = TestBed.inject(Router);
    const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    key('g');
    key('s');
    expect(go).toHaveBeenCalledWith('/datasets');
    el.remove();
  });

  it('focuses the search with / even before the deferred box has loaded, and keeps / in other fields', async () => {
    const el = await render();
    const field = document.createElement('input');
    el.append(field);
    const typed = key('/', field);
    expect(typed).toBe(true);

    field.remove();
    expect(document.getElementById('lx-global-search-input')).toBeNull();
    const event = key('/');
    // Taken at once: the key press is not left to the page, whether or not the box exists yet.
    expect(event).toBe(false);
    await vi.waitFor(() => {
      TestBed.tick();
      const box = document.getElementById('lx-global-search-input');
      expect(box).not.toBeNull();
      expect(document.activeElement).toBe(box);
    });
    el.remove();
  });
});
