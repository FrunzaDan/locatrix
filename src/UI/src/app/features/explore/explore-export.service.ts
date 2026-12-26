import { computed, inject, Injectable, signal } from '@angular/core';
import { take } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { BoundaryCollection, GeoLevel } from '../../interfaces/geography';
import {
  boundaryCredit,
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
  jsonCredits,
} from '../../core/data/download-credits';
import { downloadText, slug } from '../../shared/export/export';
import { formatPeriod } from '../../core/i18n/format';
import { ImageFooter } from '../../shared/export/image-credits';
import { valueOf } from '../../core/stores/resource-value';
import { valueViewQuery } from '../../shared/url/value-view-url';
import { ExploreDraw } from './draw/explore-draw.service';
import { ExploreMap } from './explore-map.service';
import { ExploreRankings } from './explore-rankings.service';
import { ExploreSelection } from './explore-selection.service';
import { ExploreValues } from './explore-values.service';
import { ExploreWords } from './explore-words.service';

/**
 * What the downloads say and contain: the file name, the note rows and credits of the table CSVs, the map image's
 * footer, and the GeoJSON of the choropleth with its sources and licences.
 */
@Injectable()
export class ExploreExport {
  private readonly appName = inject(APP_CONFIG).appName;
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly selection = inject(ExploreSelection);
  private readonly values = inject(ExploreValues);
  private readonly words = inject(ExploreWords);
  private readonly layers = inject(ExploreMap);
  private readonly rankings = inject(ExploreRankings);
  private readonly draw = inject(ExploreDraw);

  /** Set while the GeoJSON of a tiled level is downloaded for an export. */
  readonly exporting = signal(false);
  readonly exportFailed = signal(false);

  readonly exportContext = computed(() => {
    const o = this.selection.option();
    return o
      ? `${o.dataset.title}; ${o.indicator.name}; ${formatPeriod(this.selection.selectedPeriod())}; ${this.selection
          .sources()
          .map((s) => s.attribution)
          .join(' | ')}`
      : '';
  });
  /**
   * Note rows (sources, licences, computed values) of the table CSVs: the map level's, and a county's municipalities'.
   */
  readonly exportNotes = computed(() => [
    ...(this.values.viewed()?.notes ?? []),
    ...creditLines(credits([this.valueCredit(this.selection.mapLevel())], this.appName)),
  ]);
  readonly municipalityNotes = computed(() => [
    ...(this.rankings.uatViewed()?.viewed.notes ?? []),
    ...creditLines(credits([this.valueCredit(this.selection.fineLevel())], this.appName)),
  ]);
  readonly exportName = computed(() => {
    const view = this.values.valueView();
    // Values that could not be computed are the published ones.
    const published = view.kind === 'published' || !!this.values.viewed()?.unavailable;
    const suffix = published ? '' : `-${valueViewQuery(view).values}`;
    return `${this.selection.option()?.indicator.id ?? 'indicator'}-${this.selection.selectedPeriod() ?? ''}${suffix}`;
  });
  /** What a downloaded image of the map says under it (wave 11, agent E; owner, question 6). */
  readonly imageFooter = computed<ImageFooter | null>(() => {
    const o = this.selection.option();
    const viewed = this.values.viewed();
    const circles = this.draw.imageLayer();
    return o && viewed
      ? {
          title: this.words.legendTitle(),
          scale: this.values.scale(),
          format: this.values.formatFn(),
          computed: viewed.computed,
          notes: viewed.notes,
          ...(circles ? { layers: [circles] } : {}),
          attributions: [
            ...new Set(
              [
                ...[...this.selection.sources(), ...this.draw.sources()].map((s) => s.attribution),
                this.layers.attributionFor(this.selection.mapLevel()),
              ].filter((a) => !!a),
            ),
          ],
          disclaimer: dataDisclaimer(this.appName),
        }
      : null;
  });

  /**
   * Exports the current choropleth as GeoJSON (boundaries + value), with attribution in the collection metadata. A
   * level drawn from tiles has its GeoJSON downloaded now.
   */
  exportGeoJson(): void {
    const loaded = valueOf(this.layers.boundaries);
    const level = this.selection.mapLevel();
    if (loaded) {
      this.writeGeoJson(loaded);
      return;
    }
    if (!level || this.exporting()) {
      return;
    }
    this.exporting.set(true);
    this.exportFailed.set(false);
    this.geography
      .boundaries(level)
      .pipe(take(1))
      .subscribe({
        next: (boundaries) => {
          this.exporting.set(false);
          // The level may have changed meanwhile; export only what the map still shows.
          if (this.selection.mapLevel() === level) {
            this.writeGeoJson(boundaries);
          }
        },
        error: () => {
          this.exporting.set(false);
          this.exportFailed.set(true);
        },
      });
  }

  /** Sources, licences and computed-values notes of the shown indicator's values at a level, for the downloads. */
  private valueCredit(level: GeoLevel | null) {
    const o = this.selection.option();
    return o
      ? datasetCredit(o.dataset, this.selection.sources(), {
          appName: this.appName,
          indicatorIds: [o.indicator.id],
          levels: level ? [level] : undefined,
          levelName: (l: GeoLevel) => this.selection.levelName(l),
        })
      : null;
  }

  private boundaryCredit() {
    const level = this.selection.mapLevel();
    return level
      ? boundaryCredit(level, this.selection.levelName(level), this.catalog.boundarySource(level))
      : null;
  }

  private writeGeoJson(boundaries: BoundaryCollection): void {
    const option = this.selection.option();
    if (!option) {
      return;
    }
    const viewed = this.values.viewed();
    const collection = {
      type: 'FeatureCollection',
      metadata: {
        dataset: option.dataset.id,
        indicator: option.indicator.id,
        unit: this.values.unit(),
        period: this.selection.selectedPeriod(),
        ...(viewed?.computed ? { values: viewed?.label, notes: viewed?.notes } : {}),
      },
      // The values' and the boundaries' sources and licences; a dataset under its own licence keeps it with every
      // copy (ODbL 4.2, ADR-0018).
      ...jsonCredits(
        credits([this.valueCredit(this.selection.mapLevel()), this.boundaryCredit()], this.appName),
      ),
      features: boundaries.features.map((f) => ({
        ...f,
        properties: { ...f.properties, value: this.values.shownValues().get(f.id) ?? null },
      })),
    };
    downloadText(
      `${slug(this.exportName())}.geojson`,
      JSON.stringify(collection),
      'application/geo+json',
    );
  }
}
