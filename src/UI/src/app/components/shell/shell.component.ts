import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { CatalogStore } from '../../services/catalog-store.service';
import { IconComponent } from '../icon/icon.component';
import { formatDate } from '../../utils/format';
import { DataDisclaimerComponent } from '../data-disclaimer/data-disclaimer.component';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { ADMIN_ITEMS, NAV_ITEMS } from '../../constants/nav-items.constants';

/** Application frame: sidebar navigation (collapsible on small screens), top bar, routed content. */
@Component({
  selector: 'lx-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, DataDisclaimerComponent],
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

  protected readonly country = this.catalogStore.country;
  protected readonly dataUpdated = computed(() =>
    formatDate(this.catalogStore.catalog()?.generatedAt),
  );
  protected readonly catalogError = this.catalogStore.error;

  constructor() {
    // Close the mobile navigation after each navigation.
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.navOpen.set(false));
  }

  protected toggleNav(): void {
    this.navOpen.update((open) => !open);
  }
}
