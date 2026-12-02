import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { IconComponent } from '../icon/icon.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { ComparePanelComponent } from '../compare-panel/compare-panel.component';
import { CorrelationPanelComponent } from '../correlation-panel/correlation-panel.component';

/** Analytics workspace: time comparison across places and cross-indicator correlation. */
@Component({
  selector: 'lx-analytics-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatTabsModule,
    IconComponent,
    PageHeaderComponent,
    ComparePanelComponent,
    CorrelationPanelComponent,
  ],
  templateUrl: './analytics.component.html',
  styleUrl: './analytics.component.scss',
})
export class AnalyticsComponent {}
