import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DataVersionState, dataVersionMessage } from '../../../core/data/contract-version';
import { IconName } from '../../../core/config/icons.constants';
import { IconComponent } from '../icon/icon.component';

/** The placeholder shapes shown under "Loading…": what the content will look like, not a number. */
export type ViewSkeleton = 'none' | 'lines' | 'cards' | 'chart' | 'map' | 'table';

/**
 * Why there is nothing to show: `no-match` (a search or a filter leaves nothing), `no-data` (nothing is published for
 * this choice or level), `choose` (the reader has to pick something first); `none` when no other fits.
 */
export type EmptyReason = 'none' | 'no-match' | 'no-data' | 'choose';

const EMPTY_ICONS: Readonly<Record<EmptyReason, IconName>> = {
  none: 'inbox',
  'no-match': 'search_off',
  'no-data': 'grid_off',
  choose: 'touch_app',
};

/** Widths of the placeholder text lines (a paragraph's ragged right edge). */
const LINE_WIDTHS = [92, 78, 85, 64];

/**
 * Loading / error / empty placeholder. Errors are always shown, never swallowed. While loading it can show skeleton
 * shapes of what is coming (`skeleton`: lines of text, a row of cards, a chart, a map or a table; default none: a
 * spinner and the message), hidden from screen readers, which hear the message. Empty and error states show an icon in
 * a soft disc (an empty one by its `reason`), the sentence and, when the page projects one, an action
 * (`<button action …>`: "Clear filters", "Try again"). An error says to reload the page, unless the page's message or
 * action says what to do (`[reloadHint]="false"`). When the data source refused a file of another contract version (ADR-0063), an error state also says the
 * data is newer or older than the app, whatever the page's message.
 */
@Component({
  selector: 'lx-view-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './view-state.component.html',
  styleUrl: './view-state.component.scss',
  host: {
    '[class.is-loading]': "kind() === 'loading'",
    '[class.is-error]': "kind() === 'error'",
    '[class.is-empty]': "kind() === 'empty'",
    '[class.with-skeleton]': "kind() === 'loading' && skeleton() !== 'none'",
  },
})
export class ViewStateComponent {
  readonly kind = input<'loading' | 'error' | 'empty'>('loading');
  readonly message = input('');
  /** The shapes shown while loading; `none` keeps the compact spinner line (over a map, inside a small panel). */
  readonly skeleton = input<ViewSkeleton>('none');

  readonly reason = input<EmptyReason>('none');
  /** Whether an error ends with "Reload the page to try again.". */
  readonly reloadHint = input(true);

  protected readonly emptyIcon = computed(() => EMPTY_ICONS[this.reason()]);
  protected readonly lines = LINE_WIDTHS;
  protected readonly cards = [0, 1, 2, 3];
  protected readonly rows = [0, 1, 2, 3, 4];
  /** Bar heights of the chart placeholder, in % of its height (a shape, not data). */
  protected readonly bars = [45, 70, 55, 85, 62, 74, 50];
  protected readonly shape = computed(() => (this.kind() === 'loading' ? this.skeleton() : 'none'));
  private readonly versions = inject(DataVersionState);
  /** Why every file may fail: the published data is of another contract version than the app's. */
  protected readonly versionMessage = computed(() => {
    const problem = this.versions.problem();
    return problem && this.kind() === 'error' ? dataVersionMessage(problem) : '';
  });
}
