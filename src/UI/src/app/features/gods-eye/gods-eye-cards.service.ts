import { DestroyRef, Injectable } from '@angular/core';

/** The cards that stand over a place's or a feature's in the right column. */
export type GodsEyeCard = 'area' | 'trip' | 'stop' | 'vehicle';

/** The link's parameters that open one of these cards: a link that sets the whole view clears them. */
export const CARD_PARAMS = ['tfrom', 'tto', 'tby', 'stop'] as const;

/**
 * One card at a time on the right: each card's service says how it closes, and the one that opens has the others
 * closed. The cards do not know each other, so their services need not import one another.
 */
@Injectable({ providedIn: 'root' })
export class GodsEyeCards {
  private readonly closers = new Map<GodsEyeCard, () => void>();

  /** How a card closes, for as long as its page lives. */
  register(card: GodsEyeCard, close: () => void, page: DestroyRef): void {
    this.closers.set(card, close);
    page.onDestroy(() => {
      if (this.closers.get(card) === close) {
        this.closers.delete(card);
      }
    });
  }

  /** A card opens: the others close. */
  opening(card: GodsEyeCard): void {
    this.closeAll(card);
  }

  /** Closes them all, but for `except`: a place or a feature is shown. */
  closeAll(except?: GodsEyeCard): void {
    for (const [card, close] of [...this.closers]) {
      if (card !== except) {
        close();
      }
    }
  }
}
