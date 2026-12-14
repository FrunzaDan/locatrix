import { FORM_FIELD_DEFAULTS } from '../../../../core/config/form-field-defaults';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { of } from 'rxjs';
import { PeriodPlayerComponent } from '../../../../shared/ui/period-player/period-player.component';
import type { PlayPrepare } from '../../../../shared/ui/period-player/period-play';

/**
 * The year of an overlay shown one year at a time (ADR-0045): a year select and the period player, in God's Eye's
 * layer panel under the overlay's switch. Nothing to load before a play (the map filters the layer it has), so the
 * player gets its frames at once and fixes no colours. A shared component: it injects no services.
 */
@Component({
  selector: 'lx-overlay-time',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [MatFormFieldModule, MatSelectModule, PeriodPlayerComponent],
  templateUrl: './overlay-time.component.html',
  styleUrl: './overlay-time.component.scss',
})
export class OverlayTimeComponent {
  /** The overlay's title (the select sits under its switch). */
  readonly title = input.required<string>();
  /** The years the overlay covers, latest first. */
  readonly years = input.required<readonly string[]>();
  /** The year shown. */
  readonly year = input.required<string>();
  readonly yearChange = output<string>();

  /** A play steps through the years the layer already has: its frames are ready at once. */
  protected readonly prepare: PlayPrepare = (range) =>
    of({
      kind: 'ready' as const,
      frames: range,
      scale:
        range.length > 1
          ? {
              values: [],
              reference: { value: undefined, label: '' },
              from: range[0],
              to: range[range.length - 1],
              label: '',
            }
          : null,
      stoppedAt: null,
    });
}
