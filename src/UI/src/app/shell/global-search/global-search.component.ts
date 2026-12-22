import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { keyPress, opensSearch, platformName, searchCombo } from '../shortcuts-sheet/shortcuts';
import { SEARCH_LABEL } from './palette/palette-texts';
import { SEARCH_TRIGGER_ID } from './search-trigger-id';

/**
 * The shell's search (roadmap D1; a command palette since UX wave 3, ADR-0079): a button in the top bar, drawn like a
 * search field, that opens the palette (`palette/`): places, indicators, datasets, categories, pages and the current
 * page's tabs, with previews. `/` outside a text field and `Ctrl+K` / `⌘K` anywhere open it too; they listen on `window`
 * so a page that takes the same keys first (God's Eye's command box) keeps them. The palette's code loads on first use.
 */
@Component({
  selector: 'lx-global-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './global-search.component.html',
  styleUrl: './global-search.component.scss',
  host: { '(window:keydown)': 'onWindowKey($event)' },
})
export class GlobalSearchComponent {
  private readonly injector = inject(Injector);

  /** Set by the shell when a search key was pressed before this component had loaded: open the palette once rendered. */
  readonly autoFocus = input(false);

  protected readonly triggerId = SEARCH_TRIGGER_ID;
  protected readonly label = SEARCH_LABEL;
  protected readonly combo = searchCombo(platformName());
  protected readonly comboKeys = this.combo === '⌘K' ? 'Meta+K' : 'Control+K';
  /** The palette is open (the button says so with `aria-expanded`). */
  protected readonly open = signal(false);
  /** The open palette's dialog. */
  private ref: { close(): void } | null = null;
  private opening = false;
  private destroyed = false;

  constructor() {
    afterNextRender(() => {
      if (this.autoFocus()) {
        void this.openPalette();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.ref?.close();
    });
  }

  /** Loads the palette's code on the first hover or focus, so a click opens it at once. */
  protected warmUp(): void {
    void import('./palette/open-palette');
  }

  /** Opens the palette (once; a second call while it is open does nothing). */
  async openPalette(): Promise<void> {
    if (this.ref || this.opening) {
      return;
    }
    this.opening = true;
    try {
      const { openPalette } = await import('./palette/open-palette');
      if (this.destroyed) {
        return;
      }
      const ref = openPalette(this.injector);
      this.ref = ref;
      this.open.set(true);
      ref.closed.subscribe(() => {
        this.ref = null;
        this.open.set(false);
      });
    } finally {
      this.opening = false;
    }
  }

  /** `/` and `Ctrl+K` / `⌘K` (see `opensSearch`); inside the open palette `Ctrl+K` only stays away from the browser. */
  protected onWindowKey(event: KeyboardEvent): void {
    const press = keyPress(event);
    // The open palette is itself a modal dialog.
    if (!opensSearch(this.ref ? { ...press, inModal: false } : press)) {
      return;
    }
    event.preventDefault();
    void this.openPalette();
  }
}
