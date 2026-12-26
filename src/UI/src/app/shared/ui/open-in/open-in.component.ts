import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IndicatorRef } from '../../../interfaces/catalog';
import { compareLink, datasetLink, exploreLink, godsEyeLink } from '../../url/app-links';
import { IconComponent } from '../icon/icon.component';

/**
 * "Open in…": where else the indicator shown can be opened, with the same layer, period and place (UX wave,
 * 2026-12-05): Explore where the page asks for it, God's Eye, Compare, and the dataset's page at the indicator. Plain links, so each can open in a new
 * tab and is reachable from the keyboard; the page passes the indicator, never this component.
 */
@Component({
  selector: 'lx-open-in',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './open-in.component.html',
  styleUrl: './open-in.component.scss',
})
export class OpenInComponent {
  readonly indicator = input.required<IndicatorRef>();
  readonly period = input<string | null | undefined>(null);
  /** The selected place, carried to God's Eye and Compare. */
  readonly place = input<string | null | undefined>(null);
  /** False on the Compare page itself. */
  readonly showCompare = input(true);
  /** True where the reader is not on Explore already (Analytics, the Compare page's maps). */
  readonly showExplore = input(false);
  /** The level drawn, for Explore; without it Explore starts at its own. */
  readonly level = input<string | null | undefined>(null);

  protected readonly explore = computed(() =>
    exploreLink(this.indicator(), {
      level: this.level(),
      period: this.period(),
      place: this.place(),
    }),
  );
  protected readonly godsEye = computed(() =>
    godsEyeLink(this.indicator(), { period: this.period(), place: this.place() }),
  );
  protected readonly compare = computed(() =>
    compareLink(this.indicator(), this.place() ? [this.place()!] : []),
  );
  protected readonly dataset = computed(() =>
    datasetLink(this.indicator().datasetId, this.indicator().indicatorId),
  );
}
