import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { Icon } from '../../shared/ui/icon';
import { PageHeader } from '../../shared/ui/page-header';
import { ComparePanel } from './compare-panel';
import { CorrelationPanel } from './correlation-panel';

/** Analytics workspace: time comparison across places and cross-indicator correlation. */
@Component({
  selector: 'lx-analytics-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTabsModule, Icon, PageHeader, ComparePanel, CorrelationPanel],
  template: `
    <lx-page-header
      eyebrow="Analytics"
      title="Compare and correlate"
      subtitle="Compare an indicator over time across places, or test how two indicators move together across counties. Every view has a table and CSV export."
    />
    <section class="lx-card">
      <mat-tab-group animationDuration="0ms" mat-stretch-tabs="false">
        <mat-tab>
          <ng-template mat-tab-label
            ><lx-icon name="show_chart" class="tab-icon" /> Compare over time</ng-template
          >
          <ng-template matTabContent><lx-compare-panel /></ng-template>
        </mat-tab>
        <mat-tab>
          <ng-template mat-tab-label
            ><lx-icon name="scatter_plot" class="tab-icon" /> Correlation</ng-template
          >
          <ng-template matTabContent><lx-correlation-panel /></ng-template>
        </mat-tab>
      </mat-tab-group>
    </section>
  `,
  styles: `
    .tab-icon {
      margin-right: 6px;
    }
  `,
})
export class AnalyticsPage {}
