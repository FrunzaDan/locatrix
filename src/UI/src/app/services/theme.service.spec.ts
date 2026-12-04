import { TestBed } from '@angular/core/testing';
import {
  effectiveTheme,
  embedTheme,
  isThemeChoice,
  THEME_ATTRIBUTE,
  THEME_STORAGE_KEY,
  ThemeService,
} from './theme.service';

/** A media query list whose `matches` the test sets, firing `change` like the browser. */
class FakeQuery extends EventTarget {
  constructor(
    readonly media: string,
    public matches = false,
  ) {
    super();
  }
  set(matches: boolean): void {
    this.matches = matches;
    const event = new Event('change') as Event & { matches: boolean };
    Object.defineProperty(event, 'matches', { value: matches });
    this.dispatchEvent(event);
  }
}

describe('ThemeService (D12)', () => {
  let queries: Map<string, FakeQuery>;
  let original: typeof window.matchMedia | undefined;

  function service(): ThemeService {
    const themes = TestBed.inject(ThemeService);
    TestBed.tick();
    return themes;
  }

  beforeEach(() => {
    localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.removeAttribute(THEME_ATTRIBUTE);
    queries = new Map();
    original = window.matchMedia;
    window.matchMedia = ((media: string) => {
      let query = queries.get(media);
      if (!query) {
        query = new FakeQuery(media);
        queries.set(media, query);
      }
      return query as unknown as MediaQueryList;
    }) as typeof window.matchMedia;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    if (original) {
      window.matchMedia = original;
    } else {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
    localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.removeAttribute(THEME_ATTRIBUTE);
  });

  it('follows the system by default, live, and says it on <html>', () => {
    const themes = service();
    expect(themes.choice()).toBe('system');
    expect(themes.theme()).toBe('light');
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');

    queries.get('(prefers-color-scheme: dark)')!.set(true);
    TestBed.tick();
    expect(themes.theme()).toBe('dark');
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark');

    queries.get('(prefers-color-scheme: dark)')!.set(false);
    TestBed.tick();
    expect(themes.theme()).toBe('light');
  });

  it('remembers a choice under one key and reads it back', () => {
    const themes = service();
    themes.choose('dark');
    TestBed.tick();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(themes.theme()).toBe('dark');
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('dark');
    // An explicit choice no longer follows the system.
    queries.get('(prefers-color-scheme: dark)')!.set(false);
    TestBed.tick();
    expect(themes.theme()).toBe('dark');

    TestBed.resetTestingModule();
    expect(service().choice()).toBe('dark');
  });

  it('ignores a stored value that is not a choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    expect(service().choice()).toBe('system');
  });

  it('draws light while printing, whatever the choice', () => {
    const themes = service();
    themes.choose('dark');
    TestBed.tick();
    queries.get('print')!.set(true);
    TestBed.tick();
    expect(themes.theme()).toBe('light');
    expect(document.documentElement.getAttribute(THEME_ATTRIBUTE)).toBe('light');
    queries.get('print')!.set(false);
    TestBed.tick();
    expect(themes.theme()).toBe('dark');
  });

  it("lets an embed draw its own theme without storing it, and gives the reader's back after", () => {
    const themes = service();
    themes.choose('dark');
    themes.overrideWith('light');
    TestBed.tick();
    expect(themes.theme()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    themes.overrideWith(null);
    TestBed.tick();
    expect(themes.theme()).toBe('dark');
  });

  it('resolves choices and parameters as pure functions', () => {
    expect(effectiveTheme('system', true)).toBe('dark');
    expect(effectiveTheme('system', false)).toBe('light');
    expect(effectiveTheme('dark', false)).toBe('dark');
    expect(effectiveTheme('dark', true, true)).toBe('light');
    expect(embedTheme('dark')).toBe('dark');
    expect(embedTheme('Dark')).toBe('system');
    expect(embedTheme(undefined)).toBe('system');
    expect(isThemeChoice('light')).toBe(true);
    expect(isThemeChoice(null)).toBe(false);
  });
});
