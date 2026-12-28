import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LANGUAGE_STORAGE_KEY } from '../core/config/languages.constants';
import { provideFakeData } from '../testing/fake-data-source';
import { OPENS_PAGE } from './page-scroll.service';
import { ShellComponent } from './shell.component';
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from '../core/theme/theme.service';

@Component({ template: '<h1>Datasets page</h1>' })
class StubPageComponent {}

describe('ShellComponent', () => {
  async function render(url = '/datasets') {
    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([
          { path: 'datasets', component: StubPageComponent },
          { path: 'other', component: StubPageComponent },
        ]),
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

  it('gives the focus back when ? closes the shortcuts sheet', async () => {
    const el = await render();
    const button = el.querySelector<HTMLButtonElement>('.theme-option')!;
    button.focus();
    key('?', button);
    TestBed.tick();
    await new Promise((r) => setTimeout(r, 0));
    key('?', el.querySelector('lx-shortcuts-sheet [role="dialog"]')!);
    TestBed.tick();
    expect(el.querySelector('lx-shortcuts-sheet')).toBeNull();
    expect(document.activeElement).toBe(button);
    el.remove();
  });

  it('marks the language link busy only when this page itself is left', async () => {
    const el = await render();
    const link = el.querySelector<HTMLAnchorElement>('header a[hreflang]')!;
    link.addEventListener('click', (e) => e.preventDefault());
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }));
    TestBed.tick();
    expect(link.getAttribute('aria-busy')).toBeNull();
    link.click();
    TestBed.tick();
    expect(link.getAttribute('aria-busy')).toBe('true');
    // Back shows the page as it was left.
    window.dispatchEvent(new Event('pageshow'));
    TestBed.tick();
    expect(link.getAttribute('aria-busy')).toBeNull();
    localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    el.remove();
  });

  describe('on a small screen', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', () => ({
        matches: true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
    });
    afterEach(() => vi.unstubAllGlobals());

    async function openMenu() {
      const el = await render();
      const menu = el.querySelector<HTMLButtonElement>('.topbar .menu')!;
      menu.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('a.brand')));
      const isOpen = () => el.classList.contains('nav-open');
      expect(isOpen()).toBe(true);
      return { el, menu, isOpen };
    }

    it('opens the menu with the focus in it and the page behind out of reach', async () => {
      const { el } = await openMenu();
      expect(el.querySelector('.main')!.hasAttribute('inert')).toBe(true);
      expect(document.documentElement.style.overflow).toBe('hidden');
      el.remove();
    });

    it('closes it with its own button, without collapsing the sidebar of wide screens', async () => {
      localStorage.removeItem('lx-nav');
      const { el, menu, isOpen } = await openMenu();
      const close = el.querySelector<HTMLButtonElement>('button.rail-toggle')!;
      expect(close.getAttribute('aria-label')).toBe('Close menu');
      menu.style.display = 'block'; // jsdom applies no media query
      close.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(menu));
      expect(isOpen()).toBe(false);
      expect(el.querySelector('.main')!.hasAttribute('inert')).toBe(false);
      expect(document.documentElement.style.overflow).toBe('');
      expect(localStorage.getItem('lx-nav')).toBeNull();
      el.remove();
    });

    it('keeps it open while the page shown writes its own query, and closes it when another page opens', async () => {
      const { el, isOpen } = await openMenu();
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/datasets?q=gdp', { replaceUrl: true });
      await router.navigateByUrl('/datasets?q=gdp&level=nuts3', { replaceUrl: true });
      TestBed.tick();
      expect(isOpen()).toBe(true);
      await router.navigateByUrl('/other');
      TestBed.tick();
      expect(isOpen()).toBe(false);
      el.remove();
    });

    it('closes it on a link to the page already shown', async () => {
      const { el, isOpen } = await openMenu();
      el.querySelector<HTMLAnchorElement>('nav a[aria-label="Datasets"]')!.click();
      await vi.waitFor(() => expect(isOpen()).toBe(false));
      el.remove();
    });
  });

  it('goes to a page with g then its letter', async () => {
    const el = await render();
    const router = TestBed.inject(Router);
    const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    key('g');
    key('s');
    expect(go).toHaveBeenCalledWith('/datasets', { info: OPENS_PAGE });
    el.remove();
  });

  it('opens the search palette with / even before the deferred search has loaded, and keeps / in other fields', async () => {
    const el = await render();
    const field = document.createElement('input');
    el.append(field);
    const typed = key('/', field);
    expect(typed).toBe(true);

    field.remove();
    expect(document.getElementById('lx-search-trigger')).toBeNull();
    const event = key('/');
    // Taken at once: the key press is not left to the page, whether or not the search exists yet.
    expect(event).toBe(false);
    await vi.waitFor(() => {
      TestBed.tick();
      const box = document.getElementById('lx-palette-input');
      expect(box).not.toBeNull();
      expect(document.activeElement).toBe(box);
    });
    el.remove();
  });
});
