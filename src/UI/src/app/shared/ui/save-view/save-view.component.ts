import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
} from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { NavigationEnd } from '@angular/router';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { SavedViewsService } from '../../../core/stores/saved-views.service';
import { IconComponent } from '../icon/icon.component';
import { SaveViewDialogData } from './save-view-dialog.component';

/**
 * "Save view" (idea 9, 2026-12-10): saves the page's address, which holds the whole view, under a name in this
 * browser; saved views are listed on the dashboard. The naming dialog loads on first use. Shows "Saved" with a check
 * mark when the address shown is already saved (clicking it renames).
 */
@Component({
  selector: 'lx-save-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatIconButton, MatTooltip, IconComponent],
  template: `
    @if (compact()) {
      <button
        matIconButton
        type="button"
        aria-haspopup="dialog"
        [attr.aria-label]="label()"
        [matTooltip]="label()"
        (click)="open()"
      >
        <lx-icon [name]="saved() ? 'check' : 'bookmark'" />
      </button>
    } @else {
      <button matButton="outlined" type="button" aria-haspopup="dialog" (click)="open()">
        <lx-icon [name]="saved() ? 'check' : 'bookmark'" matButtonIcon />
        {{ label() }}
      </button>
    }
  `,
  styles: `
    /* A finger needs 44 px; the theme's buttons are 32 px, without Material's larger touch area. */
    @media (pointer: coarse) {
      button {
        --mat-icon-button-state-layer-size: 44px;
        min-height: 44px;
      }
    }
  `,
})
export class SaveViewComponent {
  /** The name offered in the dialog when the view is not saved yet. */
  readonly name = input('');
  /** Icon only, its words in a tooltip. */
  readonly compact = input(false);

  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly views = inject(SavedViewsService);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly saved = computed(() => this.views.views().some((v) => v.url === this.url()));
  protected readonly label = computed(() =>
    this.saved()
      ? $localize`:Button showing the view shown is saved; clicking it renames the saved view@@savedViews.button.saved:Saved view`
      : $localize`:Button that saves the view shown (its address) under a name, for the dashboard@@savedViews.button.save:Save view`,
  );

  protected async open(): Promise<void> {
    const url = this.router.url;
    const { SaveViewDialogComponent } = await import('./save-view-dialog.component');
    const data: SaveViewDialogData = {
      url,
      name: this.views.find(url)?.name ?? this.name(),
    };
    this.injector.get(Dialog).open(SaveViewDialogComponent, {
      injector: this.injector,
      data,
      ariaLabelledBy: 'lx-save-view-title',
      ariaModal: true,
      restoreFocus: true,
      autoFocus: 'first-tabbable',
      hasBackdrop: true,
      width: 'min(440px, calc(100vw - 24px))',
    });
  }
}
