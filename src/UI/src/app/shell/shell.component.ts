import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, PlatformLocation } from '@angular/common';
import {
  NavigationEnd,
  NavigationSkipped,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { CatalogStore } from '../core/stores/catalog-store.service';
import { IconComponent } from '../shared/ui/icon/icon.component';
import { LANGUAGE_STORAGE_KEY, LANGUAGES } from '../core/config/languages.constants';
import { languageUrl } from './language-url';
import { GlobalSearchComponent } from './global-search/global-search.component';
import { ThemeChoice, ThemeService } from '../core/theme/theme.service';
import { IconName } from '../core/config/icons.constants';
import { NavStateService } from '../core/stores/nav-state.service';
import { FragmentScrollService } from './fragment-scroll.service';
import { followsLink } from './followed-link';
import { OPENS_PAGE, PageScrollService, pathOf } from './page-scroll.service';
import { RouteProgressComponent } from './route-progress/route-progress.component';
import { SidebarComponent } from './sidebar/sidebar.component';
import { ShortcutsSheetComponent } from './shortcuts-sheet/shortcuts-sheet.component';
import { keyPress, opensSearch, resolveKey, ShortcutAction } from './shortcuts-sheet/shortcuts';
import { SEARCH_TRIGGER_ID } from './global-search/search-trigger-id';

/** The theme switch's options (D12): follow the system, or always light or dark. */
interface ThemeOption {
  readonly choice: ThemeChoice;
  readonly icon: IconName;
  readonly label: string;
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    choice: 'system',
    icon: 'contrast',
    label: $localize`:Theme switch option, a toggle button, light or dark as the device is set@@theme.shell.system:Theme as on this device`,
  },
  {
    choice: 'light',
    icon: 'light_mode',
    label: $localize`:Theme switch option, a toggle button@@theme.shell.light:Light theme`,
  },
  {
    choice: 'dark',
    icon: 'dark_mode',
    label: $localize`:Theme switch option, a toggle button@@theme.shell.dark:Dark theme`,
  },
];

const NARROW_QUERY = '(max-width: 960px)';

/** Application frame: sidebar navigation (collapsible on small screens), top bar, routed content. */
@Component({
  selector: 'lx-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    IconComponent,
    SidebarComponent,
    GlobalSearchComponent,
    RouteProgressComponent,
    ShortcutsSheetComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
  host: {
    '[class.nav-open]': 'navOpen()',
    '[class.rail]': 'rail()',
    '(document:keydown)': 'onKey($event)',
    '(window:keydown)': 'onSearchKey($event)',
    '(window:scroll)': 'onScroll()',
    '(window:pageshow)': 'switching.set(null)',
  },
})
export class ShellComponent {
  private readonly catalogStore = inject(CatalogStore);
  protected readonly navOpen = signal(false);
  private readonly themes = inject(ThemeService);
  protected readonly themeOptions = THEME_OPTIONS;
  protected readonly themeChoice = this.themes.choice;
  /** Below 960 px the sidebar slides in; while it is out of view it is inert, so Tab never reaches hidden links. */
  protected readonly narrow = signal(false);
  /** The sidebar lies over the page: the page behind it takes no focus and does not scroll. */
  protected readonly covered = computed(() => this.narrow() && this.navOpen());
  private readonly sidebar = viewChild.required(SidebarComponent);
  private readonly injector = inject(Injector);

  protected readonly nav = inject(NavStateService);
  /** The icon rail: the reader's choice, on wide screens only (below 960 px the full sidebar slides in). */
  protected readonly rail = computed(() => this.nav.railed() && !this.narrow());

  protected readonly helpOpen = signal(false);
  private readonly sheet = viewChild(ShortcutsSheetComponent);
  /** Set by `/` or `Ctrl+K` / `⌘K` before the deferred search has loaded: loads it at once and opens the palette. */
  protected readonly searchWanted = signal(false);
  private pendingGo = false;
  private goTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly showTop = signal(false);
  /** The language link just clicked: shown pressed while the other build loads (reset when Back shows this page again). */
  protected readonly switching = signal<string | null>(null);
  private readonly router = inject(Router);
  /** The path shown; null until the first navigation ends. */
  private path = this.router.navigated ? pathOf(this.router.url) : null;

  protected readonly country = this.catalogStore.country;
  protected readonly catalogError = this.catalogStore.error;

  /** This build's language ('en-US' in unit tests → 'en') and the others, each named in itself (ADR-0026). */
  private readonly language = inject(LOCALE_ID).split('-')[0].toLowerCase();
  private readonly location = inject(PlatformLocation);
  protected readonly otherLanguages = LANGUAGES.filter((l) => l.code !== this.language);
  /** Address of the current page and query in each other language, kept up to date after every navigation. */
  protected readonly languageHrefs = signal<Readonly<Record<string, string>>>({});

  constructor() {
    // Close the mobile navigation when another page opens, and point the language links at the new address.
    // In this order: a new page goes to its top, then to the element its link names.
    inject(PageScrollService);
    inject(FragmentScrollService);
    this.router.events
      .pipe(
        // Skipped: a link to the page already shown.
        filter((e) => e instanceof NavigationEnd || e instanceof NavigationSkipped),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        // Not when the page shown writes its own query (a play, the first values that arrive), nor for the first page.
        const path = pathOf(this.router.url);
        const opens = this.router.currentNavigation()?.extras.info === OPENS_PAGE;
        if (opens || (this.path !== null && path !== this.path)) {
          this.closeNav();
        }
        this.path = path;
        this.updateLanguageHrefs();
      });
    const root = inject(DOCUMENT).documentElement;
    effect(() => {
      root.style.overflow = this.covered() ? 'hidden' : '';
    });
    inject(DestroyRef).onDestroy(() => (root.style.overflow = ''));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.goTimer));
    this.updateLanguageHrefs();

    const query = typeof window !== 'undefined' ? window.matchMedia?.(NARROW_QUERY) : undefined;
    if (query) {
      this.narrow.set(query.matches);
      const update = (event: MediaQueryListEvent) => {
        this.narrow.set(event.matches);
        this.navOpen.set(false);
      };
      query.addEventListener('change', update);
      inject(DestroyRef).onDestroy(() => query.removeEventListener('change', update));
    }
  }

  /** Moves focus to the page content (the browser only scrolls to a fragment, and the router may not handle it). */
  protected skipToMain(event: Event): void {
    event.preventDefault();
    const main = document.getElementById('main-content');
    main?.focus();
    main?.scrollIntoView();
  }

  protected chooseTheme(choice: ThemeChoice): void {
    this.themes.choose(choice);
  }

  /** Global keys (one list: shortcuts-sheet/shortcuts.ts); Escape closes the narrow sidebar or the sheet. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.navOpen() && !event.defaultPrevented) {
      this.closeNav();
      return;
    }
    const result = resolveKey(keyPress(event), this.pendingGo);
    clearTimeout(this.goTimer);
    this.pendingGo = result.pendingGo;
    if (result.pendingGo) {
      this.goTimer = setTimeout(() => (this.pendingGo = false), 1500);
    }
    if (result.action) {
      this.run(result.action, event);
    }
  }

  /**
   * `/` and `Ctrl+K` / `⌘K` before the deferred search has loaded: load it, and it opens the palette. On `window`, so a
   * page that takes the keys on `document` first (God's Eye's command box) keeps them; once loaded the search handles
   * them itself.
   */
  protected onSearchKey(event: KeyboardEvent): void {
    if (opensSearch(keyPress(event)) && !document.getElementById(SEARCH_TRIGGER_ID)) {
      event.preventDefault();
      this.searchWanted.set(true);
    }
  }

  private run(action: ShortcutAction, event: KeyboardEvent): void {
    switch (action.type) {
      case 'search':
        // The search keys are taken on `window` (onSearchKey), after a page's own handlers.
        break;
      case 'rail':
        event.preventDefault();
        if (this.narrow()) {
          this.toggleNav();
        } else {
          this.nav.toggle();
        }
        break;
      case 'help':
        event.preventDefault();
        if (this.helpOpen()) {
          // The sheet's own way out: it gives the focus back.
          this.sheet()?.close();
        } else {
          this.helpOpen.set(true);
        }
        break;
      case 'go':
        event.preventDefault();
        void this.router.navigateByUrl(action.path, { info: OPENS_PAGE });
        break;
    }
  }

  protected onScroll(): void {
    const far = window.scrollY > window.innerHeight * 2;
    if (far !== this.showTop()) {
      this.showTop.set(far);
    }
  }

  /** Back to the top of a long page; the focus goes to its heading so keyboard and screen reader users start there. */
  protected backToTop(): void {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    const target =
      document.querySelector<HTMLElement>('#main-content h1') ??
      document.getElementById('main-content');
    if (target) {
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
    }
  }

  /** The menu button and the `[` key below 960 px. The focus goes into the menu, which comes before the page. */
  protected toggleNav(): void {
    if (this.navOpen()) {
      this.closeNav();
      return;
    }
    this.navOpen.set(true);
    afterNextRender(() => this.sidebar().focusFirst(), { injector: this.injector });
  }

  /** A link of the menu was followed: it closes, also when the link leads to the page shown. */
  protected onMenuClick(event: MouseEvent): void {
    if (followsLink(event)) {
      this.closeNav();
    }
  }

  /** Slides the sidebar out and gives the focus back to the menu button. */
  protected closeNav(): void {
    if (!this.navOpen()) {
      return;
    }
    this.navOpen.set(false);
    afterNextRender(
      () => document.querySelector<HTMLElement>('.topbar .menu')?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  /**
   * The switch is a plain link to the other language's build (a full page load). On click it takes the address of
   * this moment (a page may have rewritten its query since the last navigation) and remembers the choice, which the
   * root page uses to send `/` to this language next time.
   */
  protected switchLanguage(code: string, event: MouseEvent): void {
    const link = event.currentTarget;
    // A click that opens a new tab or window leaves this page as it is.
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      this.switching.set(code);
    }
    if (link instanceof HTMLAnchorElement) {
      link.href = this.languageHref(code);
    }
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
    } catch {
      // Storage blocked (private mode, policy): the switch still works, only `/` will not remember it.
    }
  }

  private updateLanguageHrefs(): void {
    if (typeof document === 'undefined') {
      return;
    }
    this.languageHrefs.set(
      Object.fromEntries(this.otherLanguages.map((l) => [l.code, this.languageHref(l.code)])),
    );
  }

  private languageHref(code: string): string {
    return languageUrl(code, this.language, new URL(document.baseURI).pathname, this.location);
  }
}
