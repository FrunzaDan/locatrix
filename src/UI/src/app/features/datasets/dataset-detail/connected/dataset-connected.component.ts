import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { DatasetInfo } from '../../../../interfaces/catalog';
import { ConnectionsService } from '../../../../shared/knowledge/connections.service';
import { ConnectedDataComponent } from '../../../../shared/ui/connected-data/connected-data.component';
import { keyIndicator } from '../../dataset-overview/dataset-overview';

/**
 * The connected data of one of a dataset's indicators (ADR-0100), on its Indicators tab: the one the address asks for,
 * else the Overview's key indicator, else the first that has any; a picker among those that have. An asked indicator
 * without connections shows another's only under that one's name.
 */
@Component({
  selector: 'lx-dataset-connected',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConnectedDataComponent],
  templateUrl: './dataset-connected.component.html',
  styleUrl: './dataset-connected.component.scss',
})
export class DatasetConnectedComponent {
  readonly dataset = input.required<DatasetInfo>();
  /** The indicator the address names. */
  readonly asked = input<string | null>(null);

  private readonly connected = inject(ConnectionsService);

  /** The indicators with connected data, in the dataset's order; empty until the files are read. */
  protected readonly choices = computed(() =>
    this.dataset().indicators.filter(
      (i) => this.connected.of({ datasetId: this.dataset().id, indicatorId: i.id }).length > 0,
    ),
  );
  private readonly wanted = linkedSignal(
    () => this.asked() ?? keyIndicator(this.dataset().indicators)?.id ?? null,
  );
  protected readonly shown = computed(() => {
    const choices = this.choices();
    const wanted = this.wanted();
    return (
      choices.find((i) => i.id === wanted) ??
      choices[0] ??
      this.dataset().indicators.find((i) => i.id === wanted)
    );
  });
  protected readonly ref = computed(() => ({
    datasetId: this.dataset().id,
    indicatorId: this.shown()?.id ?? '',
  }));

  protected choose(event: Event): void {
    this.wanted.set((event.target as HTMLSelectElement).value);
  }
}
