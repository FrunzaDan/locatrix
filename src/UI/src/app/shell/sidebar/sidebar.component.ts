import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { ADMIN_ITEMS, NAV_ITEMS } from '../../core/config/nav-items.constants';
import { formatDate } from '../../core/i18n/format';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { NavStateService } from '../../core/stores/nav-state.service';
import { DataDisclaimerComponent } from '../../shared/ui/data-disclaimer/data-disclaimer.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { OPENS_PAGE } from '../page-scroll.service';

const COLLAPSE_LABEL = $localize`:Button at the bottom of the sidebar that shrinks it to icons@@nav.sidebar.collapse:Collapse sidebar`;
const EXPAND_LABEL = $localize`:Button at the bottom of the icon rail that restores the full sidebar@@nav.sidebar.expand:Expand sidebar`;

const CLOSE_LABEL = $localize`:Button at the bottom of the sidebar on small screens, where it lies over the page; it closes it@@nav.sidebar.close:Close menu`;

/**
 * The shell's sidebar (split out of the shell to keep its styles within the budget): the brand, the pages with their
 * sliding highlight, the country and data date, and the button that shrinks it to an icon rail. The shell owns the
 * state (rail, open on a narrow screen) and passes it in; the host takes the `rail` and `nav-open` classes the styles
 * read, and draws no box of its own (`display: contents`).
 */
@Component({
  selector: 'lx-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, IconComponent, DataDisclaimerComponent],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
  host: {
    '[class.rail]': 'rail()',
    '[class.nav-open]': 'open()',
  },
})
export class SidebarComponent {
  /** The icon rail is shown (wide screens, the reader's choice). */
  readonly rail = input(false);
  /** Below 960 px: the sidebar is slid in over the page. */
  readonly open = input(false);
  /** Below 960 px: while the sidebar is out of view it is inert, so Tab never reaches hidden links. */
  readonly narrow = input(false);
  /** Below 960 px: the reader closed the sidebar with its own button. */
  readonly closed = output<void>();

  private readonly nav = inject(NavStateService);
  private readonly catalogStore = inject(CatalogStore);
  private readonly injector = inject(Injector);
  protected readonly appName = inject(APP_CONFIG).appName;
  /** A page chosen here is read from its top, also when it is the page shown. */
  protected readonly opensPage = OPENS_PAGE;
  protected readonly navItems = NAV_ITEMS;
  protected readonly adminItems = ADMIN_ITEMS;
  protected readonly country = this.catalogStore.country;
  protected readonly dataUpdated = computed(() =>
    formatDate(this.catalogStore.catalog()?.generatedAt),
  );
  protected readonly railLabel = computed(() =>
    this.narrow() ? CLOSE_LABEL : this.rail() ? EXPAND_LABEL : COLLAPSE_LABEL,
  );
  private readonly navElement = viewChild<ElementRef<HTMLElement>>('nav');
  private readonly brand = viewChild.required<ElementRef<HTMLElement>>('brand');

  /** The active link's highlight is one element that slides between the links. */
  protected readonly pillY = signal(0);
  protected readonly pillHeight = signal(0);
  protected readonly pillReady = signal(false);
  protected readonly pillAnimated = signal(false);

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => afterNextRender(() => this.positionPill(), { injector: this.injector }));
    afterNextRender(() => this.positionPill());
  }

  /** Puts the focus on the first link (the sidebar slid in over the page). */
  focusFirst(): void {
    this.brand().nativeElement.focus({ preventScroll: true });
  }

  /** The button at the bottom: on small screens there is no rail to shrink to, so it closes the sidebar. */
  protected toggleRail(): void {
    if (this.narrow()) {
      this.closed.emit();
    } else {
      this.nav.toggle();
    }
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
}
