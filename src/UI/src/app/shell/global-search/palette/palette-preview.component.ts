import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatPeriod, formatValue, unitLabel } from '../../../core/i18n/format';
import { listInWords } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { DatasetInfo, Licence } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { ConceptSummary } from '../../../shared/knowledge/concepts';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../../shared/ui/new-tab-link/new-tab-link.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { categoryLink, datasetLink, placeLink } from '../../../shared/url/app-links';
import { datasetCount, PREVIEW_TEXTS } from './palette-texts';
import { LoadState } from './idle-loader';
import { PaletteHit } from './palette-hits';
import { PlaceFact } from './place-facts';

/** How many of a category's datasets the preview lists. */
const CATEGORY_DATASETS = 5;
/** How many of a concept's figures the preview lists. */
const CONCEPT_FIGURES = 6;

/**
 * The preview of the palette's active result (UX wave 3, ADR-0079), beside the list on wide screens: a place's level,
 * parent and population (from its file, loaded by the palette once the reader rests on it); an indicator's unit,
 * levels and period range; a concept's sentence and first figures; a dataset's description, licence and sources; a category's datasets. Every value is the
 * catalog's or the place file's, shown with its source. `compact` (narrow screens): only an indicator's Explore link.
 */
@Component({
  selector: 'lx-palette-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, NewTabLinkComponent, SourceChipComponent],
  templateUrl: './palette-preview.component.html',
  styleUrl: './palette-preview.component.scss',
  host: { '[class.compact]': 'compact()' },
})
export class PalettePreviewComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);

  readonly hit = input.required<PaletteHit>();
  /** The active place's population, as the palette loads it; undefined while it is not asked for. */
  readonly population = input<LoadState<PlaceFact | null> | undefined>(undefined);
  /** The active concept (ADR-0100), as the palette holds it. */
  readonly concept = input<ConceptSummary | undefined>(undefined);
  readonly compact = input(false);

  protected readonly texts = PREVIEW_TEXTS;

  protected readonly place = computed(() => {
    const hit = this.hit();
    const entity = hit.kind === 'place' ? this.geography.entity(hit.id) : undefined;
    if (!entity) {
      return null;
    }
    const parent = this.geography.entity(entity.parentId);
    return {
      level: this.catalog.levelName(entity.level),
      parent: parent?.parentId ? { name: parent.name, link: placeLink(parent.id) } : null,
      link: placeLink(entity.id),
    };
  });

  /** The population picked from the place file, with its indicator's name, unit and sources. */
  protected readonly populationView = computed(() => {
    const state = this.population();
    if (state?.status !== 'loaded' || !state.value) {
      return null;
    }
    const fact = state.value;
    const option = this.catalog.indicatorOption(fact.ref);
    if (!option) {
      return null;
    }
    return {
      name: option.indicator.name,
      value: formatValue(fact.value, option.indicator.unit, option.indicator.decimals),
      period: formatPeriod(fact.period),
      sources: this.catalog.sources(option.dataset.sourceIds),
      ref: fact.ref,
    };
  });

  protected readonly indicator = computed(() => {
    const hit = this.hit();
    if (hit.kind !== 'indicator') {
      return null;
    }
    const [datasetId, indicatorId] = hit.id.split('/');
    const option = this.catalog.indicatorOption({ datasetId, indicatorId: indicatorId ?? '' });
    if (!option) {
      return null;
    }
    return {
      name: option.indicator.name,
      dataset: option.dataset,
      datasetLink: datasetLink(option.dataset.id),
      unit: unitLabel(option.indicator.unit),
      levels: this.levelNames(option.dataset.geoLevels),
      periods: periodRange(option.dataset.periods),
      sources: this.catalog.sources(option.dataset.sourceIds),
      ref: option.ref,
    };
  });

  protected readonly dataset = computed(() => {
    const hit = this.hit();
    const dataset = hit.kind === 'dataset' ? this.catalog.dataset(hit.id) : undefined;
    if (!dataset) {
      return null;
    }
    const sources = this.catalog.sources(dataset.sourceIds);
    return {
      dataset,
      category: this.catalog.categoryName(dataset.category),
      categoryLink: categoryLink(dataset.category),
      levels: this.levelNames(dataset.geoLevels),
      periods: periodRange(dataset.periods),
      licences: licencesOf(
        dataset,
        sources.map((s) => s.licence),
      ),
      sources,
    };
  });

  protected readonly conceptView = computed(() => {
    const concept = this.concept();
    return concept
      ? {
          description: concept.description,
          figures: concept.indicators.slice(0, CONCEPT_FIGURES).map((o) => ({
            key: o.key,
            name: o.indicator.name,
            dataset: o.dataset.title,
            link: datasetLink(o.dataset.id, o.indicator.id),
          })),
          more: Math.max(0, concept.indicators.length - CONCEPT_FIGURES),
        }
      : null;
  });

  protected readonly category = computed(() => {
    const hit = this.hit();
    if (hit.kind !== 'category') {
      return null;
    }
    const info = this.catalog.categoryInfos().find((c) => c.id === hit.id);
    const scope = new Set(this.catalog.categoryScope(hit.id));
    const datasets = this.catalog.datasets().filter((d) => scope.has(d.category));
    return {
      parent: info?.parent
        ? { name: this.catalog.categoryName(info.parent), link: categoryLink(info.parent) }
        : null,
      count: datasetCount(datasets.length),
      datasets: datasets.slice(0, CATEGORY_DATASETS).map((d) => ({
        id: d.id,
        title: d.title,
        link: datasetLink(d.id),
      })),
      more: Math.max(0, datasets.length - CATEGORY_DATASETS),
    };
  });

  private levelNames(levels: readonly GeoLevel[]): string {
    return listInWords(levels.map((l) => this.catalog.levelName(l)));
  }
}

/** "2001 – 2024" from a dataset's periods (one period: that period); empty when it has none. */
export function periodRange(periods: readonly string[]): string {
  const sorted = [...periods].sort();
  if (sorted.length === 0) {
    return '';
  }
  const first = formatPeriod(sorted[0]);
  const last = formatPeriod(sorted[sorted.length - 1]);
  return first === last ? first : `${first} – ${last}`;
}

/** The licences a dataset's values are under: its own (share-alike), else each source's once. */
export function licencesOf(dataset: DatasetInfo, sourceLicences: readonly Licence[]): Licence[] {
  if (dataset.licence) {
    return [dataset.licence];
  }
  const seen = new Set<string>();
  return sourceLicences.filter((l) => !seen.has(l.id) && !!seen.add(l.id));
}
