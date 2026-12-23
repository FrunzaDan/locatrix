import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TimetableClock } from '../timetable-clock.service';
import { formatNumber, formatUtcDate } from '../../../../core/i18n/format';
import { pluralCategory } from '../../../../core/i18n/locale';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { FeatureTableComponent } from '../../feature-table/feature-table.component';

/**
 * The scheduled trains in God's Eye's table view (ADR-0051, WCAG 1.1.1): the trains the timetable has under way at
 * the clock's date and time, with operator, where the timetable places them, destination and whether they are drawn.
 * Shown only while "Scheduled trains" is on.
 */
@Component({
  selector: 'lx-timetable-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FeatureTableComponent, IconComponent],
  template: `
    @if (clock.enabled() && clock.timetable()) {
      <h3>
        <lx-icon class="lx-head-icon" name="train" />
        <ng-container
          i18n="Heading of the scheduled trains in the table view@@timetable.table.heading"
          >Scheduled trains</ng-container
        >
      </h3>
      <p class="lx-muted">{{ when() }}</p>
      <lx-feature-table
        [columns]="columns"
        [rows]="clock.rows()"
        [selectable]="false"
        [caption]="caption"
        [entityLabel]="entityLabel"
      >
        <span lxFeatureCount>{{ count() }}</span>
      </lx-feature-table>
    }
  `,
})
export class TimetableTableComponent {
  protected readonly clock = inject(TimetableClock);

  protected readonly columns = [
    $localize`:Column header, the railway operator@@timetable.table.operator:Operator`,
    $localize`:Column header, where the timetable places the train@@timetable.table.where:Scheduled position`,
    $localize`:Column header, the train's last stop@@timetable.table.destination:Destination`,
    $localize`:Column header, whether the train is on the map@@timetable.table.onMap:On the map`,
  ];
  protected readonly caption = $localize`:Caption of the table of scheduled trains@@timetable.table.caption:Scheduled trains`;
  protected readonly entityLabel = $localize`:Plural noun for the rows of the table of scheduled trains@@timetable.table.trains:trains`;

  protected readonly when = computed(
    () =>
      $localize`:Under the heading of the scheduled trains table; date and time chosen@@timetable.table.when:Scheduled under way on ${formatUtcDate(this.clock.date() ?? '')}:date: at ${this.clock.timeText()}:time:, from the timetable, not live.`,
  );
  protected readonly count = computed(() => {
    const n = this.clock.rows().length;
    const text = formatNumber(n);
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Count of scheduled trains, plural form "one"@@timetable.table.countOne:${text}:count: train`;
      case 'few':
        return $localize`:Count of scheduled trains, plural form "few" (Romanian 0, 2–19; unused in English)@@timetable.table.countFew:${text}:count: trains`;
      default:
        return $localize`:Count of scheduled trains, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@timetable.table.countOther:${text}:count: trains`;
    }
  });
}
