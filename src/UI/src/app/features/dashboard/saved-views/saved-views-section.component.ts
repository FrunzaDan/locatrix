import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { Clipboard } from '@angular/cdk/clipboard';
import { Dialog } from '@angular/cdk/dialog';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, UrlTree } from '@angular/router';
import { map } from 'rxjs';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { IconName } from '../../../core/config/icons.constants';
import { NAV_ITEMS } from '../../../core/config/nav-items.constants';
import { formatDate, formatNumber } from '../../../core/i18n/format';
import {
  decodeViews,
  encodeViews,
  SavedViewPage,
  savedViewPage,
  SavedViewsService,
} from '../../../core/stores/saved-views.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SaveViewDialogData } from '../../../shared/ui/save-view/save-view-dialog.component';

/** One row of the list. */
interface ViewRow {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly link: UrlTree;
  readonly icon: IconName;
  readonly page: string;
  readonly saved: string;
  readonly first: boolean;
  readonly last: boolean;
}

const PAGE_ICONS: Record<SavedViewPage, IconName> = {
  explore: 'map',
  analytics: 'show_chart',
  find: 'tune',
};

/**
 * "Saved views" on the dashboard (idea 9, 2026-12-10): the Explore, Analytics and Find places views the reader saved
 * (kept in this browser only), each a link with its page and date, buttons to move, rename or remove it, and one link
 * holding the whole list (`/dashboard?views=…`). Opening such a link offers to add its views. Hidden when nothing is
 * saved and no list arrives.
 */
@Component({
  selector: 'lx-saved-views-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButton, MatIconButton, IconComponent],
  templateUrl: './saved-views-section.component.html',
  styleUrl: './saved-views-section.component.scss',
})
export class SavedViewsSectionComponent {
  private readonly views = inject(SavedViewsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly clipboard = inject(Clipboard);
  private readonly snackBar = inject(MatSnackBar);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly rows = computed<ViewRow[]>(() => {
    const list = this.views.views();
    return list.map((v, i) => {
      const page = savedViewPage(v.url) ?? 'explore';
      return {
        id: v.id,
        name: v.name,
        url: v.url,
        link: this.router.parseUrl(v.url),
        icon: PAGE_ICONS[page],
        page: NAV_ITEMS.find((n) => n.path === `/${page}`)?.label ?? page,
        saved: formatDate(v.savedAt),
        first: i === 0,
        last: i === list.length - 1,
      };
    });
  });

  /** The views a shared link brings (`?views=`). */
  protected readonly incoming = toSignal(
    this.route.queryParamMap.pipe(map((p) => decodeViews(p.get('views')))),
    { initialValue: [] },
  );
  protected readonly incomingNames = computed(() =>
    this.incoming()
      .map((v) => v.name)
      .join(', '),
  );
  /** What the live region says. */
  protected readonly said = signal('');

  protected move(id: string, delta: -1 | 1): void {
    this.views.move(id, delta);
  }

  protected remove(row: ViewRow): void {
    this.views.remove(row.id);
    this.said.set(
      $localize`:Said after a saved view was removed; the placeholder is its name@@savedViews.section.removed:Removed ${row.name}:name:.`,
    );
  }

  protected async rename(row: ViewRow): Promise<void> {
    const { SaveViewDialogComponent } =
      await import('../../../shared/ui/save-view/save-view-dialog.component');
    const data: SaveViewDialogData = { url: row.url, name: row.name };
    this.injector.get(Dialog).open(SaveViewDialogComponent, {
      injector: this.injector,
      data,
      ariaLabelledBy: 'lx-save-view-title',
      ariaModal: true,
      restoreFocus: true,
      autoFocus: 'first-tabbable',
      hasBackdrop: true,
      width: 'min(440px, calc(100vw - 24px))',
    });
  }

  /** Copies one link holding every saved view. */
  protected copyAll(): void {
    const base = this.document.baseURI;
    const link = new URL(`dashboard?views=${encodeViews(this.views.views())}`, base).href;
    const copied = this.clipboard.copy(link);
    this.snackBar.open(
      copied
        ? $localize`:Short message after the link holding every saved view was copied@@savedViews.section.copied:Link to your saved views copied`
        : $localize`:Short message when the browser refused to copy the link of the saved views@@savedViews.section.notCopied:The link could not be copied`,
      undefined,
      { duration: 4000 },
    );
  }

  protected addIncoming(): void {
    const added = this.views.addMany(this.incoming());
    this.said.set(
      $localize`:Said after views from a shared link were added; the placeholder is a number@@savedViews.section.added:Added ${formatNumber(added)}:count: views.`,
    );
    this.dropIncoming();
  }

  protected dropIncoming(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { views: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected upLabel(name: string): string {
    return $localize`:Button that moves a saved view up the list; the placeholder is its name@@savedViews.section.up:Move ${name}:name: up`;
  }

  protected downLabel(name: string): string {
    return $localize`:Button that moves a saved view down the list; the placeholder is its name@@savedViews.section.down:Move ${name}:name: down`;
  }

  protected renameLabel(name: string): string {
    return $localize`:Button that renames a saved view; the placeholder is its name@@savedViews.section.rename:Rename ${name}:name:`;
  }

  protected removeLabel(name: string): string {
    return $localize`:Button that removes a saved view; the placeholder is its name@@savedViews.section.remove:Remove ${name}:name:`;
  }
}
