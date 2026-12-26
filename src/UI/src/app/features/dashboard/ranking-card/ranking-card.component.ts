import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { exploreLink } from '../../../shared/url/app-links';
import { BarListComponent } from '../bar-list/bar-list.component';
import { mapLinkLabel } from '../dashboard-text';
import { RankingView } from '../dashboard-views';

/** One of the dashboard's rankings: its places as bars, a link to the map of the same indicator, its sources. */
@Component({
  selector: 'lx-ranking-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BarListComponent, IconComponent, RouterLink, SourceChipComponent],
  templateUrl: './ranking-card.component.html',
  styleUrl: './ranking-card.component.scss',
})
export class RankingCardComponent {
  readonly ranking = input.required<RankingView>();

  protected readonly map = computed(() => {
    const { dataset, indicator } = this.ranking().link;
    return exploreLink({ datasetId: dataset, indicatorId: indicator });
  });
  protected readonly mapLinkLabel = mapLinkLabel;
}
