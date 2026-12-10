import { ChangeDetectionStrategy, Component, inject, Injector, input } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { MatButton } from '@angular/material/button';
import { IconComponent } from '../ui/icon/icon.component';

/**
 * "Share" on the place page header (UX wave 7, ADR-0080): opens the share dialog (card image built in the browser,
 * the system share sheet, the link, embed code for the place's trend chart). The dialog loads on first use, so its
 * code is not in the page's first download.
 */
@Component({
  selector: 'lx-share-place',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton],
  template: `
    <button matButton="outlined" type="button" aria-haspopup="dialog" (click)="open()">
      <lx-icon name="share" matButtonIcon />
      <ng-container
        i18n="Button on a place page that opens the share dialog@@shareCard.button.share"
        >Share</ng-container
      >
    </button>
  `,
})
export class SharePlaceComponent {
  readonly placeId = input.required<string>();
  private readonly injector = inject(Injector);

  protected async open(): Promise<void> {
    const { ShareDialogComponent } = await import('./share-dialog.component');
    this.injector.get(Dialog).open(ShareDialogComponent, {
      injector: this.injector,
      data: { placeId: this.placeId() },
      ariaLabelledBy: 'lx-share-title',
      ariaModal: true,
      restoreFocus: true,
      autoFocus: 'first-tabbable',
      hasBackdrop: true,
      width: 'min(760px, calc(100vw - 24px))',
    });
  }
}
