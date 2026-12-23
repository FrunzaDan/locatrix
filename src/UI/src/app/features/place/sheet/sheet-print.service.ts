import { ApplicationRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { ThemeService } from '../../../core/theme/theme.service';

/**
 * Prints the page about a place ("Print a summary"), from any of its tabs. The page is built only while the browser prints:
 * on `beforeprint` it is drawn at once, before the browser takes the picture, and it is gone afterwards.
 */
@Injectable({ providedIn: 'root' })
export class SheetPrint {
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly app = inject(ApplicationRef);
  private readonly theme = inject(ThemeService);

  /** The browser prints now, by the button or by its own menu. */
  readonly printing = this.theme.isPrinting;
  private readonly wanted = signal(false);
  /** The button was pressed: the one page is printed whatever tab is open. */
  readonly asked = this.wanted.asReadonly();

  constructor() {
    // The theme service listens too, and was there first: `printing` is already true.
    this.view?.addEventListener('beforeprint', () => this.app.tick());
    this.view?.addEventListener('afterprint', () => this.wanted.set(false));
  }

  print(): void {
    this.wanted.set(true);
    this.view?.print();
  }
}
