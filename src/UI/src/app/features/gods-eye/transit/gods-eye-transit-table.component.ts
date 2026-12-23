import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { formatNumber, formatUtcDate } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { FeatureTableComponent } from '../feature-table/feature-table.component';
import { StopFinderComponent } from './stop/stop-finder.component';
import { GodsEyeTransit } from './gods-eye-transit.service';

/**
 * The scheduled city buses and trams in God's Eye's table view (wave B, ADR-0074; WCAG 1.1.1): the vehicles the
 * timetables of the cities in view have under way at the clock's date and time, with the city, where the timetable
 * places them and their destination. Shown only while "Scheduled city transit" is on.
 */
@Component({
  selector: 'lx-gods-eye-transit-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FeatureTableComponent, IconComponent, StopFinderComponent],
  template: `
    @if (transit.enabled() && transit.index()) {
      <h3>
        <lx-icon class="lx-head-icon" name="directions_bus" />
        <ng-container
          i18n="Heading of the scheduled city transit in the table view@@transit.table.heading"
          >Scheduled city transit</ng-container
        >
      </h3>
      <p class="lx-muted">{{ when() }}</p>
      <lx-stop-finder />
      <lx-feature-table
        [columns]="columns"
        [rows]="transit.rows()"
        [selectable]="false"
        [caption]="caption"
        [entityLabel]="entityLabel"
      >
        <span lxFeatureCount>{{ count() }}</span>
      </lx-feature-table>
    }
  `,
})
export class GodsEyeTransitTableComponent {
  protected readonly transit = inject(GodsEyeTransit);

  protected readonly columns = [
    $localize`:Column header, the city and operator of a bus or tram@@transit.table.city:City`,
    $localize`:Column header, where the timetable places the bus or tram@@transit.table.where:Scheduled position`,
    $localize`:Column header, where the bus or tram is going@@transit.table.destination:Destination`,
  ];
  protected readonly caption = $localize`:Caption of the table of scheduled city transit@@transit.table.caption:Scheduled city buses and trams in view`;
  protected readonly entityLabel = $localize`:Plural noun for the rows of the table of scheduled city transit@@transit.table.vehicles:vehicles`;

  protected readonly when = computed(
    () =>
      $localize`:Under the heading of the scheduled city transit table; date and time of the clock@@transit.table.when:Scheduled under way on ${formatUtcDate(this.transit.date() ?? '')}:date: at ${this.transit.timeText()}:time: in the cities in view, from the timetables, not live.`,
  );
  protected readonly count = computed(() => {
    const n = this.transit.rows().length;
    const text = formatNumber(n);
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Count of scheduled city vehicles, plural form "one"@@transit.table.countOne:${text}:count: vehicle`;
      case 'few':
        return $localize`:Count of scheduled city vehicles, plural form "few" (Romanian 0, 2–19; unused in English)@@transit.table.countFew:${text}:count: vehicles`;
      default:
        return $localize`:Count of scheduled city vehicles, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@transit.table.countOther:${text}:count: vehicles`;
    }
  });
}
