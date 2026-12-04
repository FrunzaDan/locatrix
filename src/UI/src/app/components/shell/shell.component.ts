import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  LOCALE_ID,
  signal,
} from '@angular/core';
import { PlatformLocation } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { CatalogStore } from '../../services/catalog-store.service';
import { IconComponent } from '../icon/icon.component';
import { formatDate } from '../../utils/format';
import { DataDisclaimerComponent } from '../data-disclaimer/data-disclaimer.component';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { ADMIN_ITEMS, NAV_ITEMS } from '../../constants/nav-items.constants';
import { LANGUAGE_STORAGE_KEY, LANGUAGES } from '../../constants/languages.constants';
import { languageUrl } from '../../utils/language-url';
import { GlobalSearchComponent } from '../global-search/global-search.component';
import { ThemeChoice, ThemeService } from '../../services/theme.service';
import { IconName } from '../../constants/icons.constants';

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
    RouterLinkActive,
    IconComponent,
    DataDisclaimerComponent,
    GlobalSearchComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
  host: { '[class.nav-open]': 'navOpen()' },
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
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.navOpen.set(false);
        this.updateLanguageHrefs();
      });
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
