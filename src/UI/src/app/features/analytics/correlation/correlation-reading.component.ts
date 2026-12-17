import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { formatNumber } from '../../../core/i18n/format';
import { MIN_GROUP_SIZE } from '../../../shared/analytics/stats';
import { CorrelationResidualsComponent } from './correlation-residuals.component';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';
import { CorrelationReading } from './correlation-reading.service';
import { CorrelationChart } from './correlation-chart.service';
import { CorrelationExport } from './correlation-export.service';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { EvidenceLadderComponent } from '../../../shared/ui/evidence-ladder/evidence-ladder.component';

/**
 * Under the correlation chart: "Above or below the trend" (2D, wave 19), "Reading this chart" in sentences (with the
 * paradox check's sentence when most parent places go the other way), "How sure is this pattern?" (2D, the evidence
 * ladder, ADR-0091), r by lag (2D, with a lag) and "How to read this chart". None while the next case loads. Reads the panel's {@link CorrelationReading}.
 */
@Component({
  selector: 'lx-correlation-reading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollHintDirective,
    CorrelationResidualsComponent,
    IconComponent,
    EvidenceLadderComponent,
  ],
  templateUrl: './correlation-reading.component.html',
  styleUrl: './correlation-reading.component.scss',
})
export class CorrelationReadingComponent {
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);
  private readonly statistics = inject(CorrelationReading);

  protected readonly is3d = this.selection.is3d;
  protected readonly holding = inject(CorrelationChart).holding;
  protected readonly xAxis = this.data.xAxis;
  protected readonly yAxis = this.data.yAxis;
  protected readonly sources = this.data.sources;
  protected readonly residualView = this.statistics.residualView;
  protected readonly residualsOpen = this.statistics.residualsOpen;
  protected readonly residualCsvNotes = inject(CorrelationExport).residualCsvNotes;
  protected readonly readingLines = this.statistics.readingLines;
  protected readonly threeWayLines = this.statistics.threeWayLines;
  protected readonly lagTable = this.statistics.lagTable;
  protected readonly evidence = this.statistics.evidence;
  protected readonly minGroupSize = MIN_GROUP_SIZE;

  protected setLag(k: number | null): void {
    this.selection.lagK.set(k);
  }

  protected fixed(value: number | null, decimals: number): string {
    return formatNumber(value, decimals);
  }
}
