import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { formatNumber } from '../../../../core/i18n/format';
import { flagLegend } from '../../../../shared/analytics/flags';
import { ageLabel, childrenAndOlderText } from './generation-texts';
import { AgeFigures, childrenAndOlderAt, earlierYears, Generation } from './generations';

/**
 * Every age group of the place in the latest year as a bar, with an earlier year's count as an outline over it. The table is
 * the chart: the numbers of both years stand beside each bar.
 */
@Component({
  selector: 'lx-age-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './age-chart.component.html',
  styleUrl: './generation-tables.scss',
})
export class AgeChartComponent {
  readonly figures = input.required<AgeFigures>();
  /** The generation picked above: its age group today is in bold. */
  readonly generation = input.required<Generation>();

  protected readonly earlier = computed(() => earlierYears(this.figures()));
  protected readonly year = linkedSignal(() => this.earlier()[0]);
  protected readonly latest = computed(() => this.figures().years.at(-1) ?? 0);

  protected readonly rows = computed(() => {
    const { bands } = this.figures();
    const now = this.latest();
    const then = this.year();
    const own = this.generation().points.find((p) => p.year === now)?.from;
    const counts = bands.map((b) => ({ b, now: b.counts.get(now), then: b.counts.get(then) }));
    const top = Math.max(...counts.flatMap((c) => [c.now?.value ?? 0, c.then?.value ?? 0]), 1);
    return counts.map((c) => ({
      from: c.b.from,
      label: ageLabel(c.b.from, c.b.to),
      now: formatNumber(c.now?.value),
      then: formatNumber(c.then?.value),
      fill: ((c.now?.value ?? 0) / top) * 100,
      outline: ((c.then?.value ?? 0) / top) * 100,
      picked: c.b.from === own,
      flags: [c.now?.flag, c.then?.flag],
    }));
  });
  protected readonly anyPicked = computed(() => this.rows().some((r) => r.picked));
  protected readonly flags = computed(() => flagLegend(this.rows().flatMap((r) => r.flags)));
  protected readonly sums = computed(() => {
    const { bands } = this.figures();
    return childrenAndOlderText(
      childrenAndOlderAt(bands, this.year()),
      childrenAndOlderAt(bands, this.latest()),
    );
  });
}
