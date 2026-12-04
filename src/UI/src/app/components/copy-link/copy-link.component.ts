import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { IconComponent } from '../icon/icon.component';

let nextFieldId = 0;

/** What the live region says after a copy. */
export const LINK_COPIED = $localize`:Screen-reader announcement after the page's link was copied@@datasets.copyLink.copiedSaid:Link copied.`;
export const LINK_NOT_COPIED = $localize`:Screen-reader announcement when the browser refused to copy the link, which is shown in a field@@datasets.copyLink.notCopiedSaid:The link could not be copied. It is selected in the field below: copy it by hand.`;

/**
 * "Copy link": copies the page's current address (`location.href`), whose query parameters hold the whole view, so
 * the link reopens the same view. Says so twice: a snackbar (seen) and a polite live region (heard; the snackbar
 * itself is silent so the message is not read twice). When the browser refuses the copy, it says so and shows the
 * link selected in a read-only field to copy by hand. Injects only the CDK clipboard and the snackbar.
 */
@Component({
  selector: 'lx-copy-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatIconButton, MatTooltip, IconComponent],
  templateUrl: './copy-link.component.html',
  styleUrl: './copy-link.component.scss',
})
export class CopyLinkComponent {
  /** `filled` over a map (God's Eye's floating buttons); `outlined` among a page's controls. */
  readonly appearance = input<'outlined' | 'filled'>('outlined');
  /** Icon only, its words in a tooltip (on hover and focus), where a row of controls has no room for them. */
  readonly compact = input(false);

  private readonly clipboard = inject(Clipboard);
  private readonly snackBar = inject(MatSnackBar);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  /** What the live region says; a trailing no-break space alternates so the same message is said again. */
  protected readonly said = signal('');
  protected readonly fieldId = `lx-copy-link-field-${nextFieldId++}`;
  /** The link that could not be copied, shown in a field; null after a copy that worked. */
  protected readonly manualLink = signal<string | null>(null);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private again = false;

  protected copy(): void {
    const link = this.document.location.href;
    if (this.clipboard.copy(link)) {
      this.manualLink.set(null);
      this.say(LINK_COPIED);
      this.snackBar.open(
        $localize`:Short message after the page's link was copied@@datasets.copyLink.copiedSnack:Link copied`,
        undefined,
        { duration: 3000, politeness: 'off' },
      );
      return;
    }
    this.manualLink.set(link);
    this.say(LINK_NOT_COPIED);
    this.snackBar.open(
      $localize`:Short message when the browser refused to copy the link@@datasets.copyLink.notCopiedSnack:The link could not be copied`,
      undefined,
      { duration: 5000, politeness: 'off' },
    );
    afterNextRender(
      () => {
        const field = this.field()?.nativeElement;
        field?.focus();
        field?.select();
      },
      { injector: this.injector },
    );
  }

  private say(text: string): void {
    this.again = !this.again;
    this.said.set(this.again ? text : `${text}\u00a0`);
  }
}
