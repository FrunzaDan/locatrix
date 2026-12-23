import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  Injectable,
  InjectionToken,
  Signal,
  signal,
} from '@angular/core';
import { ColorTheme } from './palette';

/** What the reader chose in the shell: follow the system, or always light or dark. */
export type ThemeChoice = 'system' | ColorTheme;

/** The one `localStorage` key of the choice (no tracking: it never leaves the browser). Read by `index.html` too. */
export const THEME_STORAGE_KEY = 'lx-theme';

/** The attribute on `<html>` that holds the theme drawn (`light`/`dark`); styles.scss sets `color-scheme` from it. */
export const THEME_ATTRIBUTE = 'data-theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const PRINT_QUERY = 'print';

/** Whether a value read from storage or a URL is a choice. */
export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === 'system' || value === 'light' || value === 'dark';
}

/** The theme an embed draws for its `theme=` parameter (D12): `light` or `dark`, anything else the system's. */
export function embedTheme(param: string | null | undefined): ThemeChoice {
  return param === 'light' || param === 'dark' ? param : 'system';
}

/** The theme drawn: printing is always light; else the override (an embed's `theme=`), else the reader's choice. */
export function effectiveTheme(
  choice: ThemeChoice,
  systemDark: boolean,
  printing = false,
): ColorTheme {
  if (printing) {
    return 'light';
  }
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
}

/**
 * Dark mode (D12): the reader's choice (System / Light / Dark, remembered in `localStorage`), the theme drawn (a
 * signal that follows `prefers-color-scheme` live while the choice is System, and is light while printing), and the
 * `data-theme` attribute on `<html>`, from which styles.scss sets `color-scheme` (every `light-dark()` token and the
 * Material theme follow it). `index.html` sets the same attribute from storage before the first paint, so a stored
 * Dark never flashes light. `/embed/map` overrides the choice with its `theme=` parameter, without storing it.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly storedChoice = signal<ThemeChoice>(this.readStored());
  private readonly override = signal<ThemeChoice | null>(null);
  private readonly systemDark = signal(false);
  private readonly printing = signal(false);
  /** The browser prints now (its dialog, or a print preview). */
  readonly isPrinting = this.printing.asReadonly();

  /** The reader's choice (the shell's switch). */
  readonly choice = this.storedChoice.asReadonly();
  /** The theme drawn now. */
  readonly theme: Signal<ColorTheme> = computed(() =>
    effectiveTheme(this.override() ?? this.storedChoice(), this.systemDark(), this.printing()),
  );

  constructor() {
    const view = this.document.defaultView;
    const destroyRef = inject(DestroyRef);
    for (const [query, target] of [
      [DARK_QUERY, this.systemDark],
      [PRINT_QUERY, this.printing],
    ] as const) {
      const list = typeof view?.matchMedia === 'function' ? view.matchMedia(query) : undefined;
      if (!list) {
        continue;
      }
      target.set(list.matches);
      const update = (event: MediaQueryListEvent) => target.set(event.matches);
      list.addEventListener('change', update);
      destroyRef.onDestroy(() => list.removeEventListener('change', update));
    }
    // A print dialog: the attribute turns light at once (the media query's change may come after the snapshot).
    if (view) {
      const before = () => {
        this.printing.set(true);
        this.apply('light');
      };
      const after = () => this.printing.set(view.matchMedia?.(PRINT_QUERY).matches ?? false);
      view.addEventListener('beforeprint', before);
      view.addEventListener('afterprint', after);
      destroyRef.onDestroy(() => {
        view.removeEventListener('beforeprint', before);
        view.removeEventListener('afterprint', after);
      });
    }
    effect(() => this.apply(this.theme()));
  }

  /** Sets and remembers the reader's choice. */
  choose(choice: ThemeChoice): void {
    this.storedChoice.set(choice);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, choice);
    } catch {
      // Storage blocked (private mode, policy): the switch still works for this page.
    }
  }

  /** Draws `choice` instead of the reader's (an embed's `theme=`), without storing it; null ends the override. */
  overrideWith(choice: ThemeChoice | null): void {
    this.override.set(choice);
  }

  private apply(theme: ColorTheme): void {
    this.document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
  }

  private readStored(): ThemeChoice {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      return isThemeChoice(stored) ? stored : 'system';
    } catch {
      return 'system';
    }
  }
}

/**
 * The theme drawn, for components that draw colours themselves (map, charts, legends, image downloads). An ambient
 * value like the locale: a shared component reads it without depending on the service, and a spec can provide a
 * signal of its own. Defaults to {@link ThemeService.theme}.
 */
export const COLOR_THEME = new InjectionToken<Signal<ColorTheme>>('COLOR_THEME', {
  providedIn: 'root',
  factory: () => inject(ThemeService).theme,
});
