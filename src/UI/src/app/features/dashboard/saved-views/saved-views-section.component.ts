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
import { pluralCategory } from '../../../core/i18n/locale';
import {
  decodeViews,
  encodeViews,
  SAVED_VIEWS_LIMIT,
  SavedViewPage,
  savedViewPage,
  SavedViewsService,
} from '../../../core/stores/saved-views.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { focusAfterRender } from '../focus-after';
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

  /** The offer stays because the list is full: how many views it can hold, in words. */
  protected readonly full = signal('');

  /** Moves a view; the same button keeps the focus or, at the end of the list where it is disabled, the other one. */
  protected move(id: string, delta: -1 | 1): void {
    this.views.move(id, delta);
    focusAfterRender(this.injector, this.document, () => {
      const wanted = this.button(id, `[data-move="${delta}"]`);
      return wanted && !wanted.disabled ? wanted : this.button(id, `[data-move="${-delta}"]`);
    });
  }

  /** Removes a view; the focus goes to the row that takes its place, or to the page's title with the last one. */
  protected remove(row: ViewRow): void {
    const ids = this.rows().map((r) => r.id);
    const at = ids.indexOf(row.id);
    const next = ids[at + 1] ?? ids[at - 1];
    this.views.remove(row.id);
    this.full.set('');
    focusAfterRender(this.injector, this.document, () =>
      next ? this.button(next, '[data-remove]') : this.heading(),
    );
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

  /** Adds the link's views and says how many. When some did not fit, the offer stays and says why. */
  protected addIncoming(): void {
    const incoming = this.incoming();
    const added = this.views.addMany(incoming);
    this.snackBar.open(addedText(added), undefined, { duration: 4000 });
    if (incoming.some((v) => !this.views.find(v.url))) {
      this.full.set(
        $localize`:Under the views a shared link offers, when they do not all fit; the placeholder is a number@@savedViews.section.full:You have saved ${SAVED_VIEWS_LIMIT}:count: views, the most kept. Remove some to add the rest.`,
      );
      this.said.set(this.full());
      return;
    }
    this.dropIncoming();
  }

  protected dropIncoming(): void {
    this.full.set('');
    focusAfterRender(this.injector, this.document, () => this.heading());
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { views: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private button(id: string, selector: string): HTMLButtonElement | null {
    return this.document.querySelector(`[data-saved-view="${id}"] ${selector}`);
  }

  private heading(): HTMLElement | null {
    return this.document.getElementById('saved-views-heading');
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

/** "Added 3 views.", in the plural form of the language; none: they were all saved already, or none fitted. */
function addedText(added: number): string {
  const n = formatNumber(added);
  if (added === 0) {
    return $localize`:Short message after the views of a shared link were asked for and none was added (already saved, or the list is full)@@savedViews.section.addedNone:No view was added.`;
  }
  switch (pluralCategory(added)) {
    case 'one':
      return $localize`:Short message after views from a shared link were added, plural form one (1)@@savedViews.section.addedOne:Added ${n}:count: view.`;
    case 'few':
      return $localize`:Short message after views from a shared link were added, plural form few (Romanian 2–19; unused in English)@@savedViews.section.addedFew:Added ${n}:count: views.`;
    default:
      return $localize`:Short message after views from a shared link were added, plural form other (English 2+; Romanian 20+)@@savedViews.section.added:Added ${n}:count: views.`;
  }
}
