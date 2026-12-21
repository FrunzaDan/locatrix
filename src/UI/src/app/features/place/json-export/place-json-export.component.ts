import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { PlaceArtifact } from '../../../interfaces/place';
import { downloadText } from '../../../shared/export/export';
import { IconComponent } from '../../../shared/ui/icon/icon.component';

/**
 * Downloads the whole place as one JSON file (ADR-0025 amendment). The credits entries of its datasets are in another
 * file, read when the button is pressed: a failure is said and nothing is downloaded, never a file without them.
 */
@Component({
  selector: 'lx-place-json-export',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton],
  template: `
    <button
      matButton="outlined"
      type="button"
      [attr.aria-busy]="busy() || null"
      [disabled]="busy()"
      (click)="download()"
    >
      <lx-icon
        [name]="busy() ? 'progress_activity' : 'download'"
        matButtonIcon
        [class.spin]="busy()"
      />
      JSON
    </button>
    <span class="lx-visually-hidden" role="status" aria-live="polite" aria-atomic="true">{{
      said()
    }}</span>
  `,
})
export class PlaceJsonExportComponent {
  readonly file = input.required<PlaceArtifact>();

  private readonly dataSource = inject(LocatrixDataSource);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly busy = signal(false);
  protected readonly said = signal('');

  protected async download(): Promise<void> {
    if (this.busy()) {
      return;
    }
    const file = this.file();
    this.busy.set(true);
    this.said.set('');
    try {
      const whole = await firstValueFrom(this.dataSource.wholePlace(file));
      downloadText(`${file.id}.json`, JSON.stringify(whole), 'application/json');
    } catch (error) {
      console.error('The JSON file of the place could not be made', error);
      const text = $localize`:Message when the JSON download of a place could not be made, because the file with its sources and licences did not load@@placePage.jsonExport.failed:The JSON file could not be made, because its list of sources and licences could not be loaded. Reload the page and try again.`;
      this.said.set(text);
      this.snackBar.open(text, undefined, { duration: 8000, politeness: 'off' });
    } finally {
      this.busy.set(false);
    }
  }
}
