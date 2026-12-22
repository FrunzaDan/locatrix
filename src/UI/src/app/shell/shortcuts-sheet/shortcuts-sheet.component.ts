import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  afterNextRender,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { SHORTCUTS } from './shortcuts';

/**
 * The keyboard shortcuts sheet: a non-modal dialog listing the global keys from the one list the shell's key
 * handler reads (`SHORTCUTS`). It takes the focus when opened; Escape or the close button closes it and returns the
 * focus to where it was.
 */
@Component({
  selector: 'lx-shortcuts-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './shortcuts-sheet.component.html',
  styleUrl: './shortcuts-sheet.component.scss',
})
export class ShortcutsSheetComponent {
  /** Fired when the reader closes the sheet. */
  readonly closed = output<void>();

  protected readonly shortcuts = SHORTCUTS;
  private readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');
  private readonly previous = inject(DOCUMENT).activeElement;

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.focus());
  }

  /** Gives the focus back and closes; the shell calls it for the `?` key. */
  close(): void {
    if (this.previous instanceof HTMLElement && this.previous.isConnected) {
      this.previous.focus();
    }
    this.closed.emit();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  }
}
