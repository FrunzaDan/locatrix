import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { IconComponent } from '../../ui/icon/icon.component';
import { CatalogStore } from '../../../core/stores/catalog-store.service';

/**
 * An indicator's description (ADR-0044): the text is not in the core catalog. After its first render (never before
 * the page's first paint) this asks the store for its dataset's descriptions file (`catalog-descriptions/`, wave 15
 * amendment: a few hundred bytes), unless the page already asked for the details (the dataset page, About), which hold
 * the descriptions too. It shows a loading line until the text arrives, an error line when it fails (with `status`),
 * nothing when the dataset has no description for the indicator. Inline text: the parent gives the paragraph and style.
 */
@Component({
  selector: 'lx-indicator-description',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './indicator-description.component.html',
  styles: `
    .state-icon {
      margin-inline-end: 4px;
      vertical-align: -0.2em;
    }
  `,
})
export class IndicatorDescriptionComponent {
  private readonly catalog = inject(CatalogStore);
  readonly datasetId = input.required<string>();
  readonly indicatorId = input.required<string>();
  /** Whether to show the loading and error lines; off where the page shows one for all its details. */
  readonly status = input(true);

  private readonly rendered = signal(false);
  protected readonly description = computed(() =>
    this.catalog.indicatorDescription(this.datasetId(), this.indicatorId()),
  );
  private readonly fromDetails = computed(() => this.catalog.detailsRequested());
  protected readonly failed = computed(() =>
    this.fromDetails()
      ? !!this.catalog.detailsResource.error()
      : this.catalog.descriptionsState(this.datasetId())?.status === 'error',
  );
  protected readonly loading = computed(
    () =>
      !this.failed() &&
      (this.fromDetails()
        ? !this.catalog.detailsResource.hasValue()
        : this.catalog.descriptionsState(this.datasetId())?.status !== 'loaded'),
  );

  constructor() {
    afterNextRender(() => this.rendered.set(true));
    effect(() => {
      if (this.rendered() && !this.fromDetails()) {
        this.catalog.loadDescriptions(this.datasetId());
      }
    });
  }
}
