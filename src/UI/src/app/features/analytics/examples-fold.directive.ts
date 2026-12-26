import { afterNextRender, Directive, ElementRef, inject, Injector, output } from '@angular/core';
import { bringStartIntoView, SCROLL_GAP, TOP_BAR } from '../../shared/ui/tab-bar/tab-start';

/** A click with no modifier: with one, or with the middle button, a link opens in a new tab or window. */
export function plainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/**
 * Makes a tab's list of example questions behave like a dropdown: choosing an `.example` in it (a click, or Enter) or
 * Escape asks its component to close it (`foldClose`), the focus goes to its summary and, once the list has
 * closed, the summary is brought back when the reader had scrolled past it. A link opened in a new tab leaves the list
 * open. A click outside does too: the list is in the page's flow, and closing it would move what was clicked.
 */
@Directive({
  selector: 'details[lxExamplesFold]',
  host: {
    '(click)': 'onClick($event)',
    '(keydown.escape)': 'onEscape($event)',
    '(toggle)': 'onToggle()',
  },
})
export class ExamplesFoldDirective {
  private readonly details = inject<ElementRef<HTMLDetailsElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private closing = false;

  /** The list is to close; its component does it, with its own state and motion. */
  readonly foldClose = output<void>();

  /** Asks for the close. The focus moves first: the list's body may become inert or go. */
  close(): void {
    this.closing = true;
    this.details.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
    this.foldClose.emit();
  }

  protected onClick(event: MouseEvent): void {
    const example = (event.target as Element | null)?.closest?.('.example');
    if (example && (!(example instanceof HTMLAnchorElement) || plainClick(event))) {
      this.close();
    }
  }

  protected onEscape(event: Event): void {
    if (this.details.open && !event.defaultPrevented) {
      event.preventDefault();
      this.close();
    }
  }

  /** Measured once closed: the page is shorter then, and the browser may have moved it. */
  protected onToggle(): void {
    if (!this.closing || this.details.open) {
      return;
    }
    this.closing = false;
    afterNextRender(() => bringStartIntoView(this.details, TOP_BAR + SCROLL_GAP), {
      injector: this.injector,
    });
  }
}
