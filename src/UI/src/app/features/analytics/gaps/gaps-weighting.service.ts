import { computed, inject, Injectable } from '@angular/core';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { LorenzPoint } from '../../../shared/analytics/inequality';
import { GapsNotesInput } from './gaps-report';
import { GapsSelection } from './gaps-selection.service';
import { WEIGHT_FAILED, WEIGHT_HINT, WEIGHT_REASONS } from './gaps-texts';
import {
  periodWeighting,
  placesWithoutWeight,
  weightedLorenz,
  weightedPairs,
  weightRuns,
} from './gaps-weights';

/**
 * "Weight by population" of the Gaps tab (wave 22, plan question 13): whether it is offered and on, each period's
 * weighted measures, the weighted Lorenz curve, the populations used (credited) and the notes' input. The weights are
 * the catalog's population of the same year at the level (`GapsSelection.weightSources`, ADR-0057). The measures over
 * time come from the pipeline's Gaps series file when it holds them for the same populations
 * (`GapsSelection.fileWeighting`): then only the shown periods' values and populations are loaded, for the Lorenz curve;
 * otherwise every period is loaded and weighted here.
 */
@Injectable()
export class GapsWeighting {
  private readonly catalog = inject(CatalogStore);
  private readonly selection = inject(GapsSelection);

  readonly on = this.selection.weightOn;
  readonly active = this.selection.weightActive;
  /** Why it is not offered, in words; null when it is. */
  readonly reason = computed(() => {
    const reason = this.selection.weightReason();
    return reason ? WEIGHT_REASONS[reason] : null;
  });
  private readonly failed = computed(() => this.active() && !!this.selection.weightIndexes.error());
  /** Whether the measures shown are weighted: on, and the populations loaded. */
  readonly weighted = computed(
    () => this.active() && !this.failed() && this.selection.weightsAt().size > 0,
  );
  readonly hint = computed(() => this.reason() ?? (this.failed() ? WEIGHT_FAILED : WEIGHT_HINT));
  readonly loading = computed(() => this.selection.weightIndexes.isLoading());

  /** The Lorenz curve's values, or the populations that weight them, are on their way: no reason is given yet. */
  readonly lorenzLoading = computed(
    () => this.selection.valuesLoading(this.selection.period()) || this.loading(),
  );

  /** Each period's weighted measures, in the order of the periods; empty while not weighted. */
  readonly periods = computed(() => {
    if (!this.weighted()) {
      return [];
    }
    const file = this.selection.fromFile() ? this.selection.fileWeighting() : null;
    if (file) {
      return file.periods;
    }
    const weightsAt = this.selection.weightsAt();
    const basis = this.selection.basis();
    return this.selection
      .periodValues()
      .map((p) => periodWeighting(p.period, p.values, weightsAt.get(p.period) ?? null, basis));
  });
  /** The populations used, each with the periods it weights. */
  readonly runs = computed(() =>
    this.weighted()
      ? weightRuns(
          this.periods().map((p) => p.period),
          this.selection.weightSources(),
        )
      : [],
  );
  /** The source chip of each population used. */
  readonly chips = computed(() =>
    this.runs().map((r) => ({
      key: `${r.population.ref.datasetId}/${r.population.ref.indicatorId}`,
      sources: this.catalog.sources(r.population.dataset.sourceIds),
      datasetId: r.population.ref.datasetId,
      indicatorId: r.population.ref.indicatorId,
    })),
  );
  /** The catalog options of the populations used (credits). */
  readonly options = computed(() =>
    this.runs().map((r) => this.catalog.indicatorOption(r.population.ref)),
  );

  /** The weighted Lorenz curve of a period's values; null without a population of its year or valid values. */
  lorenz(period: string, values: ReadonlyMap<string, number>): LorenzPoint[] | null {
    const weights = this.selection.weightsAt().get(period);
    return weights ? weightedLorenz(weightedPairs(values, weights).pairs) : null;
  }

  /** Weighted, and the period has no population of its year. */
  noPopulation(period: string | null): boolean {
    return this.weighted() && !!period && !this.selection.weightsAt().get(period);
  }

  /** The notes' input while weighted; undefined otherwise. */
  readonly notesInput = computed<GapsNotesInput['weighting']>(() =>
    this.weighted()
      ? {
          sources: this.selection.weightSources(),
          periods: this.periods(),
          withoutWeight: this.withoutWeight(),
        }
      : undefined,
  );

  /** The places with a value but no population at one weighted period at least, counted once. */
  private withoutWeight(): number {
    const file = this.selection.fromFile() ? this.selection.fileWeighting() : null;
    return file
      ? file.withoutWeight
      : placesWithoutWeight(this.selection.periodValues(), this.selection.weightsAt());
  }

  /** The CSV's weighted columns while weighted; undefined otherwise. */
  readonly csvInput = computed(() =>
    this.weighted()
      ? { periods: this.periods(), sources: this.selection.weightSources() }
      : undefined,
  );
}
