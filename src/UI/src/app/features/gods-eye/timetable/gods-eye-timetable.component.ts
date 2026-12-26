import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { LayerShortcuts } from '../finder/layer-shortcuts.service';
import { TimetableClock, TRAIN_COLOR } from './timetable-clock.service';
import { formatNumber, formatUtcDate } from '../../../core/i18n/format';
import { themedColor } from '../../../core/theme/palette';
import { HeadingKeyComponent } from '../../../shared/map/heading-key/heading-key.component';
import { MapMarkerComponent } from '../../../shared/map/map-marker/map-marker.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { dayLabel } from './train-day/gods-eye-train-day.service';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';

/**
 * "Scheduled trains" in God's Eye's overlays (ADR-0051): a switch, and while on the chip "Scheduled positions from the
 * timetable, not live", the timetable's validity, the date and time shown, the count of trains under way, the legend
 * and the operators and sources credited. The clock is `TimetableClock`; its date, 24-hour slider and play are in the
 * timeline bar (`lx-gods-eye-timeline`, wave B, ADR-0074), one control per thing on screen.
 */
@Component({
  selector: 'lx-gods-eye-timetable',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatSlideToggle,
    HeadingKeyComponent,
    IconComponent,
    MapMarkerComponent,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './gods-eye-timetable.component.html',
  styleUrl: './gods-eye-timetable.component.scss',
})
export class GodsEyeTimetableComponent {
  protected readonly clock = inject(TimetableClock);
  private readonly theme = inject(COLOR_THEME);
  private readonly shortcuts = inject(LayerShortcuts);

  /** "Play the whole day" pressed; the page runs it (`GodsEyeTrainDay`). */
  readonly dayAsked = output<void>();
  /** Something else says how many trains there are. */
  readonly quiet = input(false);
  protected readonly dayText = computed(() => dayLabel(this.clock.stepped()));

  /** The trains' colour as the layer has it: the marker draws it in the page's theme. */
  protected readonly trainMark = TRAIN_COLOR;
  /** The same in the page's theme, for the legend's dashed line. */
  protected readonly trainColor = computed(() => themedColor(TRAIN_COLOR, this.theme()));

  /** The clock's date as text; the date, the time and play are in the timeline bar (wave B, ADR-0074). */
  protected readonly dateText = computed(() => {
    const date = this.clock.date();
    return date ? formatUtcDate(date) : '';
  });

  protected readonly operators = computed(() =>
    (this.clock.timetable()?.operators ?? []).map((o) => o.name).join(', '),
  );

  protected readonly validity = computed(() => {
    const t = this.clock.timetable();
    return t
      ? $localize`:Under the scheduled trains switch; the dates the timetable is valid@@timetable.panel.validity:Timetable ${t.period.replace('-', '–')}:period:, valid ${formatUtcDate(t.validFrom)}:from: – ${formatUtcDate(t.validTo)}:to:`
      : '';
  });

  protected switchTrains(on: boolean): void {
    this.shortcuts.switched('scheduled:trains', on);
    this.clock.setEnabled(on);
  }

  protected readonly countText = computed(() => {
    const all = this.clock.trains().length;
    const drawn = this.clock.drawnCount();
    return $localize`:How many scheduled trains are under way at the chosen time and how many are on the map@@timetable.panel.count:Trains under way by the timetable: ${formatNumber(all)}:count:, on the map: ${formatNumber(drawn)}:drawn:`;
  });
}
