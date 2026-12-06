import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { TimetableClock, TRAIN_COLOR } from './timetable-clock.service';
import { formatNumber, formatUtcDate } from '../../../core/i18n/format';
import { themedColor } from '../../../core/theme/palette';
import { clockText, DAY_SECONDS } from './timetable-clock';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';

/** The slider's step: one minute. */
const STEP_SECONDS = 60;

/**
 * "Scheduled trains" in God's Eye's overlays (ADR-0051): a switch, and while on the chip "Scheduled positions from the
 * timetable, not live", a date within the timetable's validity, a 24-hour slider with its time as text, the count of
 * trains under way and the operators and sources credited. No play button and no animation: the trains jump to where
 * the timetable puts them at the time chosen, so nothing moves under reduced motion. The clock is `TimetableClock`.
 */
@Component({
  selector: 'lx-gods-eye-timetable',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatSlideToggle,
    MatSlider,
    MatSliderThumb,
    IconComponent,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './gods-eye-timetable.component.html',
  styleUrl: './gods-eye-timetable.component.scss',
})
export class GodsEyeTimetableComponent {
  protected readonly clock = inject(TimetableClock);
  private readonly catalog = inject(CatalogStore);
  private readonly theme = inject(COLOR_THEME);

  /** The trains' colour in the page's theme, for the legend. */
  protected readonly trainColor = computed(() => themedColor(TRAIN_COLOR, this.theme()));

  protected readonly maxSeconds = DAY_SECONDS - STEP_SECONDS;
  protected readonly step = STEP_SECONDS;
  protected readonly clockText = clockText;

  protected readonly sources = computed(() =>
    this.catalog.sources(this.clock.timetable()?.credits?.sources.map((s) => s.id) ?? []),
  );

  protected readonly operators = computed(() =>
    (this.clock.timetable()?.operators ?? []).map((o) => o.name).join(', '),
  );

  protected readonly validity = computed(() => {
    const t = this.clock.timetable();
    return t
      ? $localize`:Under the scheduled trains switch; the dates the timetable is valid@@timetable.panel.validity:Timetable ${t.period.replace('-', '–')}:period:, valid ${formatUtcDate(t.validFrom)}:from: – ${formatUtcDate(t.validTo)}:to:`
      : '';
  });

  protected readonly countText = computed(() => {
    const all = this.clock.trains().length;
    const drawn = this.clock.drawnCount();
    return $localize`:How many scheduled trains are under way at the chosen time and how many are on the map@@timetable.panel.count:Trains scheduled under way: ${formatNumber(all)}:count:, on the map: ${formatNumber(drawn)}:drawn:`;
  });

  protected readonly sliderLabel = $localize`:Accessible name of the time slider of the scheduled trains@@timetable.panel.timeLabel:Time of day of the scheduled trains`;

  protected onDate(value: string): void {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      this.clock.chosenDate.set(value);
    }
  }
}
