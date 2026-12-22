import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { IconComponent } from '../icon/icon.component';
import {
  cleanViewName,
  SAVED_VIEW_NAME_MAX,
  SAVED_VIEWS_LIMIT,
  SavedViewsService,
} from '../../../core/stores/saved-views.service';

/** What the dialog is opened with: the address to save and the name to offer. */
export interface SaveViewDialogData {
  readonly url: string;
  readonly name: string;
}

/** The naming dialog of "Save view": one field, Save and Cancel; Enter saves. */
@Component({
  selector: 'lx-save-view-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [IconComponent, RouterLink, MatButton, MatFormFieldModule, MatInput],
  templateUrl: './save-view-dialog.component.html',
  styleUrl: './save-view-dialog.component.scss',
})
export class SaveViewDialogComponent {
  protected readonly data = inject<SaveViewDialogData>(DIALOG_DATA);
  private readonly ref = inject(DialogRef);
  private readonly views = inject(SavedViewsService);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly maxLength = SAVED_VIEW_NAME_MAX;
  protected readonly existing = this.views.find(this.data.url);
  protected readonly name = signal(this.data.name);
  protected readonly problem = signal<string | null>(null);

  protected typed(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
    this.problem.set(null);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.save();
  }

  protected save(): void {
    if (!cleanViewName(this.name())) {
      this.problem.set(
        $localize`:Error in the Save view dialog when the name is empty@@savedViews.dialog.nameNeeded:Give the view a name.`,
      );
      return;
    }
    const result = this.views.save(this.name(), this.data.url);
    if (result === 'full') {
      this.problem.set(
        $localize`:Error in the Save view dialog when the most views are saved; the placeholder is a number@@savedViews.dialog.full:You have saved ${SAVED_VIEWS_LIMIT}:count: views, the most kept. Remove one on the dashboard first.`,
      );
      return;
    }
    if (result === 'refused') {
      this.problem.set(
        $localize`:Error in the Save view dialog when this page cannot be saved@@savedViews.dialog.refused:This page cannot be saved as a view.`,
      );
      return;
    }
    this.snackBar.open(
      result === 'already'
        ? $localize`:Short message after a saved view was renamed@@savedViews.dialog.renamed:Saved view renamed`
        : $localize`:Short message after a view was saved; it is listed on the dashboard@@savedViews.dialog.saved:View saved. It is on the dashboard.`,
      undefined,
      { duration: 4000 },
    );
    this.ref.close();
  }

  protected close(): void {
    this.ref.close();
  }
}
