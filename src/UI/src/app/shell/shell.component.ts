import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import { PlatformLocation } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { CatalogStore } from '../core/stores/catalog-store.service';
import { IconComponent } from '../shared/ui/icon/icon.component';
import { formatDate } from '../core/i18n/format';
import { DataDisclaimerComponent } from '../shared/ui/data-disclaimer/data-disclaimer.component';
import { APP_CONFIG } from '../core/config/app-config.constants';
import { ADMIN_ITEMS, NAV_ITEMS } from '../core/config/nav-items.constants';
import { LANGUAGE_STORAGE_KEY, LANGUAGES } from '../core/config/languages.constants';
import { languageUrl } from './language-url';
import { GlobalSearchComponent } from './global-search/global-search.component';
import { ThemeChoice, ThemeService } from '../core/theme/theme.service';
import { IconName } from '../core/config/icons.constants';
import { NavStateService } from '../core/stores/nav-state.service';
import { FragmentScrollService } from './fragment-scroll.service';
import { RouteProgressComponent } from './route-progress/route-progress.component';
import { ShortcutsSheetComponent } from './shortcuts-sheet/shortcuts-sheet.component';
import {
  isInMap,
  isTypingTarget,
  keyPress,
  opensSearch,
  resolveKey,
  ShortcutAction,
} from './shortcuts-sheet/shortcuts';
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

const COLLAPSE_LABEL = $localize`:Button at the bottom of the sidebar that shrinks it to icons@@nav.sidebar.collapse:Collapse sidebar`;
const EXPAND_LABEL = $localize`:Button at the bottom of the icon rail that restores the full sidebar@@nav.sidebar.expand:Expand sidebar`;

const NARROW_QUERY = '(max-width: 960px)';

/** Application frame: sidebar navigation (collapsible on small screens), top bar, routed content. */
@Component({
  selector: 'lx-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    IconComponent,
    DataDisclaimerComponent,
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
  },
})
export class ShellComponent {
  private readonly catalogStore = inject(CatalogStore);
  protected readonly appName = inject(APP_CONFIG).appName;
  protected readonly navItems = NAV_ITEMS;
  protected readonly adminItems = ADMIN_ITEMS;
  protected readonly navOpen = signal(false);
  private readonly themes = inject(ThemeService);
  protected readonly themeOptions = THEME_OPTIONS;
  protected readonly themeChoice = this.themes.choice;
  /** Below 960 px the sidebar slides in; while it is out of view it is inert, so Tab never reaches hidden links. */
  protected readonly narrow = signal(false);

  protected readonly nav = inject(NavStateService);
  /** The icon rail: the reader's choice, on wide screens only (below 960 px the full sidebar slides in). */
  protected readonly rail = computed(() => this.nav.railed() && !this.narrow());
  protected readonly railLabel = computed(() => (this.rail() ? EXPAND_LABEL : COLLAPSE_LABEL));
  private readonly navElement = viewChild<ElementRef<HTMLElement>>('nav');
  private readonly injector = inject(Injector);

  /** The active link's highlight is one element that slides between the links. */
  protected readonly pillY = signal(0);
  protected readonly pillHeight = signal(0);
  protected readonly pillReady = signal(false);
  protected readonly pillAnimated = signal(false);

  protected readonly helpOpen = signal(false);
  /** Set by `/` or `Ctrl+K` / `⌘K` before the deferred search has loaded: loads it at once and opens the palette. */
  protected readonly searchWanted = signal(false);
  private pendingGo = false;
  private goTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly showTop = signal(false);
  /** The language link just clicked: shown pressed while the other build loads. */
  protected readonly switching = signal<string | null>(null);
  private readonly router = inject(Router);

  protected readonly country = this.catalogStore.country;
  protected readonly dataUpdated = computed(() =>
    formatDate(this.catalogStore.catalog()?.generatedAt),
  );
  protected readonly catalogError = this.catalogStore.error;

  /** This build's language ('en-US' in unit tests → 'en') and the others, each named in itself (ADR-0026). */
  private readonly language = inject(LOCALE_ID).split('-')[0].toLowerCase();
  private readonly location = inject(PlatformLocation);
  protected readonly otherLanguages = LANGUAGES.filter((l) => l.code !== this.language);
  /** Address of the current page and query in each other language, kept up to date after every navigation. */
  protected readonly languageHrefs = signal<Readonly<Record<string, string>>>({});

  constructor() {
    // Close the mobile navigation after each navigation, and point the language links at the new address.
    inject(FragmentScrollService);
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.navOpen.set(false);
        this.updateLanguageHrefs();
        afterNextRender(() => this.positionPill(), { injector: this.injector });
      });
    afterNextRender(() => this.positionPill());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.goTimer));
    this.updateLanguageHrefs();

    const query = typeof window !== 'undefined' ? window.matchMedia?.(NARROW_QUERY) : undefined;
    if (query) {
      this.narrow.set(query.matches);
      const update = (event: MediaQueryListEvent) => this.narrow.set(event.matches);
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

  /** Moves the highlight under the active link (its position does not change between the rail and the full sidebar). */
  private positionPill(): void {
    const active = this.navElement()?.nativeElement.querySelector<HTMLElement>('a.active');
    if (!active) {
      this.pillReady.set(false);
      return;
    }
    this.pillY.set(active.offsetTop);
    this.pillHeight.set(active.offsetHeight);
    if (!this.pillReady()) {
      this.pillReady.set(true);
      // Slide only from the second position on: the first one is placed without moving from the top.
      requestAnimationFrame(() => this.pillAnimated.set(true));
    }
  }

  /** Global keys (one list: shortcuts-sheet/shortcuts.ts); Escape closes the narrow sidebar or the sheet. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.navOpen() && !event.defaultPrevented) {
      this.navOpen.set(false);
      document.querySelector<HTMLElement>('.topbar .menu')?.focus();
      return;
    }
    const result = resolveKey(
      {
        key: event.key,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        alt: event.altKey,
        typing: isTypingTarget(event.target),
        inMap: isInMap(event.target),
        defaultPrevented: event.defaultPrevented,
      },
      this.pendingGo,
    );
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
        this.helpOpen.update((open) => !open);
        break;
      case 'go':
        event.preventDefault();
        void this.router.navigateByUrl(action.path);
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

  protected toggleRail(): void {
    this.nav.toggle();
  }

  protected toggleNav(): void {
    this.navOpen.update((open) => !open);
  }

  /**
   * The switch is a plain link to the other language's build (a full page load). On click it takes the address of
   * this moment (a page may have rewritten its query since the last navigation) and remembers the choice, which the
   * root page uses to send `/` to this language next time.
   */
  protected switchLanguage(code: string, event: MouseEvent): void {
    const link = event.currentTarget;
    this.switching.set(code);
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
