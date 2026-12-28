import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore, IndicatorOption } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import {
  isAxisCandidate,
  isForbiddenPair,
  offeredInPickers,
} from '../../shared/indicators/indicator-traits';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { NO_LAYER } from './map-url-state';

/** A group of the indicator pickers: a dataset and its indicators. */
export interface LayerGroup {
  readonly label: string;
  readonly items: readonly { readonly label: string; readonly value: string }[];
}

/**
 * Which indicators God's Eye maps: the fill layer (`layer=`; none, the basemap only, by default and for `none`; owner
 * 2026-12-16) and the second indicator of a bivariate map (`compare=`).
 */
@Injectable()
export class GodsEyeLayerChoice {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);

  private readonly layerOptions = computed<IndicatorOption[]>(() => {
    const levels = this.levels.boundaryLevels();
    // A band's bounds are not offered on their own (ADR-0041 amendment).
    return this.catalog
      .indicatorOptions()
      .filter((o) => o.dataset.geoLevels.some((l) => levels.includes(l)) && offeredInPickers(o));
  });

  /** Indicators grouped by dataset; datasets published at the fine level say so in their label. */
  readonly indicatorGroups = computed<LayerGroup[]>(() => {
    const fine = this.levels.fineLevel();
    const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
    for (const o of this.layerOptions()) {
      const label =
        fine && o.dataset.geoLevels.includes(fine)
          ? $localize`:Group of indicators in the layer list, for a dataset also published at the finer level (e.g. municipalities)@@godsEye.layers.datasetByLevel:${o.dataset.title}:dataset: · by ${this.levels.levelNoun(fine)}:level:`
          : o.dataset.title;
      const group = groups.get(o.dataset.id) ?? { label, items: [] };
      group.items.push({ label: o.indicator.name, value: o.key });
      groups.set(o.dataset.id, group);
    }
    return [...groups.values()];
  });

  /** Indicator on the map, or null for the basemap only (the default, and what an unknown layer falls back to). */
  readonly layerKey = linkedSignal({
    source: () => ({
      link: { layer: this.link.query.layer() },
      deps: this.layerOptions().map((o) => o.key),
    }),
    computation: this.link.writes.follow<{ layer: string | undefined }, string[], string | null>(
      ({ layer: requested }, keys) => {
        if (!requested || requested === NO_LAYER) {
          return null;
        }
        return keys.includes(requested) ? requested : null;
      },
    ),
  });
  readonly layerSelectValue = computed(() => this.layerKey() ?? NO_LAYER);

  readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.layerKey() ?? '')),
  );

  /** Which periods the layer has per level; for a dataset published per year, without loading its rows. */
  readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /**
   * The levels the layer has values at: a dataset by county and municipality may hold an indicator at one of them only
   * (seats of a county council). The dataset's levels until its outline has loaded, or when it has none.
   */
  readonly layerGeoLevels = computed<readonly GeoLevel[]>(() => {
    const option = this.option();
    if (!option) {
      return [];
    }
    const { dataset, indicator } = option;
    const outline = valueOf(this.outline);
    if (outline?.datasetId !== dataset.id) {
      return dataset.geoLevels;
    }
    const mapped = this.levels.boundaryLevels();
    const held = dataset.geoLevels.filter(
      (level) =>
        mapped.includes(level) &&
        outline.periods(
          indicator.id,
          level,
          new Set(this.geography.atLevel(level).map((p) => p.id)),
        ).length > 0,
    );
    return held.length > 0 ? held : dataset.geoLevels;
  });

  // ── Bivariate mode: a second indicator ──
  /** Indicators that can be compared with the layer (any other mapped indicator). */
  readonly compareGroups = computed<LayerGroup[]>(() => {
    const current = this.layerKey();
    const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
    // Categorical values are no axis, and justice data is never laid over civic data (ADR-0048).
    const layer = this.option()?.indicator;
    if (!isAxisCandidate(layer)) {
      return [];
    }
    for (const o of this.layerOptions()) {
      if (
        o.key === current ||
        !isAxisCandidate(o.indicator) ||
        isForbiddenPair(layer, o.indicator)
      ) {
        continue;
      }
      const group = groups.get(o.dataset.id) ?? { label: o.dataset.title, items: [] };
      group.items.push({ label: o.indicator.name, value: o.key });
      groups.set(o.dataset.id, group);
    }
    return [...groups.values()];
  });

  readonly compareKey = linkedSignal({
    source: () => ({
      link: { compare: this.link.query.compare() },
      deps: this.compareGroups().flatMap((g) => g.items.map((i) => i.value)),
    }),
    computation: this.link.writes.follow<{ compare: string | undefined }, string[], string | null>(
      ({ compare: requested }, keys) => (requested && keys.includes(requested) ? requested : null),
      (previous, keys) => (previous && keys.includes(previous) ? previous : null),
    ),
  });
  readonly compareOption = computed(() =>
    this.layerKey()
      ? this.catalog.indicatorOption(parseIndicatorKey(this.compareKey() ?? ''))
      : undefined,
  );

  setLayer(key: string): void {
    this.layerKey.set(key === NO_LAYER ? null : key);
  }

  setCompare(key: string): void {
    this.compareKey.set(key === NO_LAYER ? null : key);
  }
}
