import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { IconComponent } from '../icon/icon.component';

/**
 * Says which parts of a shared link (query parameters) could not be used and what is shown instead. Shown by
 * every page that reads its state from the URL (Analytics, Explore, God's Eye); hidden when there is nothing to say.
 */
@Component({
  selector: 'lx-link-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconButton, IconComponent],
  templateUrl: './link-notice.component.html',
  styleUrl: './link-notice.component.scss',
})
export class LinkNoticeComponent {
  readonly notices = input.required<readonly string[]>();
  readonly dismissed = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The focused button goes with the notice: focus moves to the page's heading, or the keyboard starts at the top. */
  protected dismiss(): void {
    this.dismissed.emit();
    const heading = this.host.nativeElement.closest('main')?.querySelector<HTMLElement>('h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  }
}
