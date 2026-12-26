import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../../core/config/icons.constants';
import { ValueFlag } from '../../analytics/flags';
import { AppLink } from '../../url/app-links';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { numberAndUnit } from './number-and-unit';

/**
 * Stat tile: label, hero value (proportional figures, system sans; its unit smaller beside it) with the source's flag in words, optional delta
 * and caption. The value fades and rises in when it appears or changes (never counted up through other numbers).
 * With `link` the label links onward and its hit area covers the tile, which lifts under the pointer; content
 * projected into the tile (a `lx-source-chip`) sits at its foot and keeps its own links.
 */
@Component({
  selector: 'lx-kpi-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, ValueFlagComponent, RouterLink],
  templateUrl: './kpi-card.component.html',
  styleUrl: './kpi-card.component.scss',
  host: { '[class.linked]': '!!link()' },
})
export class KpiCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  protected readonly parts = computed(() => numberAndUnit(this.value()));
  readonly delta = input('');
  readonly caption = input('');
  readonly icon = input<IconName | null>(null);
  /** The source's status flag on the value (ADR-0009 amendment). */
  readonly flag = input<ValueFlag | null>(null);
  /** Where the tile leads (`shared/url/app-links.ts`): the label becomes the link, the whole tile its target. */
  readonly link = input<AppLink | null>(null);
  /** An arrow for the direction of the change in `delta` (`changeIcon()`); direction only, never better or worse. */
  readonly trend = input<IconName | null>(null);
}
