import { ConnectedPosition, Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { ComponentRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { PlacePreviewCardComponent } from './place-preview-card.component';

const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 },
];

/**
 * The one place preview card there is (UX wave 3, ADR-0079): opening for another link replaces it, scrolling, Escape
 * and `close()` remove it. The card never takes focus.
 */
@Injectable({ providedIn: 'root' })
export class PlacePreviewService {
  private readonly overlay = inject(Overlay);
  private readonly document = inject(DOCUMENT);
  private ref: OverlayRef | null = null;
  private card: ComponentRef<PlacePreviewCardComponent> | null = null;

  private readonly anchorSignal = signal<HTMLElement | null>(null);
  /** The link the card is open for; null when none. */
  readonly anchor = this.anchorSignal.asReadonly();

  /** Whether the device has a pointer that can hover; touch screens get no preview. */
  canHover(): boolean {
    return this.document.defaultView?.matchMedia?.('(hover: hover)').matches ?? false;
  }

  open(anchor: HTMLElement, placeId: string): void {
    this.close();
    const ref = this.overlay.create({
      positionStrategy: this.overlay
        .position()
        .flexibleConnectedTo(anchor)
        .withPositions(POSITIONS)
        .withPush(true)
        .withViewportMargin(8),
      scrollStrategy: this.overlay.scrollStrategies.close(),
      panelClass: 'lx-place-preview-panel',
    });
    this.card = ref.attach(new ComponentPortal(PlacePreviewCardComponent));
    this.card.setInput('placeId', placeId);
    ref.keydownEvents().subscribe((e) => e.key === 'Escape' && this.close());
    ref.detachments().subscribe(() => this.close());
    this.ref = ref;
    this.anchorSignal.set(anchor);
  }

  close(): void {
    const ref = this.ref;
    this.ref = null;
    this.card = null;
    this.anchorSignal.set(null);
    ref?.dispose();
  }
}
