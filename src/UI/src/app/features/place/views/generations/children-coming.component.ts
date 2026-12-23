import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatNumber } from '../../../../core/i18n/format';
import { flagLegend } from '../../../../shared/analytics/flags';
import { SMALL_GROUP } from '../../../../shared/analytics/small-groups';
import { birthsChangeText, comingText, turnsLabel } from './generation-texts';
import { ChildrenComing } from './generations';

/** The children born lately, by the year they reach the school age: births, never a forecast of pupils. */
@Component({
  selector: 'lx-children-coming',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './children-coming.component.html',
  styleUrl: './generation-tables.scss',
})
export class ChildrenComingComponent {
  readonly children = input.required<ChildrenComing>();
  /** When children start school in this country, in its own words. */
  readonly school = input.required<string>();
  /** Which births the source counts here, in the country's words. */
  readonly counted = input.required<string>();

  protected readonly turns = computed(() => turnsLabel(this.children().schoolAge));
  protected readonly first = computed(() => {
    const { coming, schoolAge } = this.children();
    return coming.length > 0 ? comingText(coming[0], schoolAge) : null;
  });
  protected readonly change = computed(() => {
    const { change } = this.children();
    return change ? birthsChangeText(change.first, change.last) : null;
  });
  protected readonly rows = computed(() => {
    const { coming } = this.children();
    const top = Math.max(...coming.map((b) => b.value), 1);
    return coming.map((b) => ({
      ...b,
      text: formatNumber(b.value),
      fill: (b.value / top) * 100,
    }));
  });
  protected readonly small = computed(() =>
    this.children().coming.some((b) => b.value < SMALL_GROUP),
  );
  protected readonly flags = computed(() => flagLegend(this.children().coming.map((b) => b.flag)));
}
