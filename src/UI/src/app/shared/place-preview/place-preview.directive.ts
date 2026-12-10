import { computed, Directive, ElementRef, inject, input, OnDestroy } from '@angular/core';
import { PLACE_PREVIEW_ID } from './place-preview-card.component';
import { PREVIEW_DELAY_MS } from './place-preview';
import { PlacePreviewService } from './place-preview.service';

/**
 * `<a [routerLink]="…" [lxPlacePreview]="place.id">`: after the pointer rests {@link PREVIEW_DELAY_MS} on the link (or
 * the keyboard focuses it) a small card says what the place is. Nothing opens on touch screens or on a click's focus,
 * nothing is fetched on a fast pass, the card never takes focus and closes on leave, blur, Escape, click and scroll.
 */
@Directive({
  selector: '[lxPlacePreview]',
  host: {
    '(mouseenter)': 'onEnter()',
    '(mouseleave)': 'cancel()',
    '(focus)': 'onFocus()',
    '(blur)': 'cancel()',
    '(click)': 'cancel()',
    '(keydown.escape)': 'cancel()',
    '[attr.aria-describedby]': 'describedBy()',
  },
})
export class PlacePreviewDirective implements OnDestroy {
  /** The place's id (or a former id: the card resolves it). */
  readonly lxPlacePreview = input.required<string>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly service = inject(PlacePreviewService);
  private timer: ReturnType<typeof setTimeout> | null = null;

  protected readonly describedBy = computed(() =>
    this.service.anchor() === this.element ? PLACE_PREVIEW_ID : null,
  );

  protected onEnter(): void {
    if (this.service.canHover()) {
      this.schedule();
    }
  }

  protected onFocus(): void {
    if (this.focusedByKeyboard()) {
      this.schedule();
    }
  }

  protected cancel(): void {
    this.clearTimer();
    if (this.service.anchor() === this.element) {
      this.service.close();
    }
  }

  ngOnDestroy(): void {
    this.cancel();
  }

  private focusedByKeyboard(): boolean {
    try {
      return this.element.matches(':focus-visible');
    } catch {
      return false;
    }
  }

  private schedule(): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.service.open(this.element, this.lxPlacePreview());
    }, PREVIEW_DELAY_MS);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
