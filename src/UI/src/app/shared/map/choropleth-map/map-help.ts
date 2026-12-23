import { afterNextRender, ElementRef, Injector, Signal, signal } from '@angular/core';

/** The list of the map's keys: whether it is open, and where the focus goes back to when it closes. */
export class MapHelp {
  private readonly shown = signal(false);
  readonly open = this.shown.asReadonly();
  private returnTo: HTMLElement | null = null;

  constructor(
    private readonly dialog: Signal<ElementRef<HTMLElement> | undefined>,
    private readonly injector: Injector,
  ) {}

  /** The "Keyboard" control: opens or closes the list. */
  toggle(opener: EventTarget | null): void {
    if (this.open()) {
      this.close();
    } else {
      this.show(opener instanceof HTMLElement ? opener : null);
    }
  }

  /** Opens the list and moves the focus into it; `returnTo` gets it back when it closes. */
  show(returnTo: HTMLElement | null): void {
    this.returnTo = returnTo;
    this.shown.set(true);
    afterNextRender(() => this.dialog()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Closes the list (Escape or its close button). */
  close(): void {
    this.shown.set(false);
    this.returnTo?.focus();
    this.returnTo = null;
  }
}
