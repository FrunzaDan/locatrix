import { afterNextRender, Directive, ElementRef, inject, OnDestroy } from '@angular/core';

/**
 * Reveals a card once as it scrolls into view (UX wave, agent P): fade and rise. The content is visible by default;
 * only a card that starts below the fold is hidden, after the first render, and shown again the moment it nears the
 * viewport (or in print, or under reduced motion, or without IntersectionObserver, where nothing is hidden at all).
 */
@Directive({ selector: '[lxReveal]' })
export class RevealOnScrollDirective implements OnDestroy {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private observer: IntersectionObserver | null = null;

  constructor() {
    afterNextRender(() => {
      const win = this.element.ownerDocument.defaultView;
      if (!win || !('IntersectionObserver' in win)) {
        return;
      }
      if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
      }
      // Already on screen (or above it): nothing to reveal.
      if (this.element.getBoundingClientRect().top <= win.innerHeight) {
        return;
      }
      this.element.classList.add('lx-reveal', 'lx-reveal-pending');
      this.observer = new win.IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting || e.boundingClientRect.bottom <= 0)) {
            this.element.classList.remove('lx-reveal-pending');
            this.observer?.disconnect();
          }
        },
        { rootMargin: '0px 0px -8% 0px' },
      );
      this.observer.observe(this.element);
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
