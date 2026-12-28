import { computed, inject, Injectable } from '@angular/core';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { OverlayInfo } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { bivariateCellShort, bivariateCellText } from '../../shared/analytics/bivariate';
import { creditLines, credits, datasetCredit } from '../../core/data/download-credits';
import { rankedValues } from '../../shared/analytics/coverage-gaps';
import { valueFlag } from '../../shared/analytics/flags';
import { formatPeriod } from '../../core/i18n/format';
import { rankOrder } from '../../shared/analytics/insights';
import { rankedPlaceIds } from '../../shared/map/map-places';
import { valueOf } from '../../core/stores/resource-value';
import { FeatureTableRow } from './feature-table/feature-table.component';
import {
  GeoValueDetails,
  GeoValueRow,
  SecondValue,
} from '../../shared/ui/geo-value-table/geo-value-table.component';
import { GodsEyeBivariate } from './gods-eye-bivariate.service';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { GodsEyePanels } from './gods-eye-panels.service';
import { GodsEyeValues } from './gods-eye-values.service';
import { drawnTest, hiddenKinds, kindsShownText } from '../../shared/map/overlay-kinds';
import { yearFilter } from '../../shared/map/overlay-time';
import { propertyText, shownProperties } from './overlay-entry';
import { rankDirection } from '../../shared/indicators/indicator-traits';
import { PlaceNames } from '../../shared/geography/place-names';

/** An active overlay in the table view: its features as rows, or why they cannot be listed. */
export interface OverlayTable {
  readonly info: OverlayInfo;
  /** Drawn from tiles (ADR-0016): the app never has the features, so the table offers the download instead. */
  readonly tiled: boolean;
  /** Said when kinds switched off in the legend are left out (`kindsShownText`); null otherwise. */
  readonly kindsShown: string | null;
  readonly columns: readonly string[];
  /** Its file could not be loaded. */
  readonly failed: boolean;
  /** Null while the file loads or when it failed. */
  readonly rows: readonly FeatureTableRow[] | null;
}

/**
 * The table view of God's Eye (WCAG 1.1.1; `table=1`): every place of the level filled with its value, rank and flag
 * (both indicators on a bivariate map), its CSV's context and credits (ADR-0025), and each active overlay's features.
 * Built only while the table is open.
 */
@Injectable()
export class GodsEyeTable {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly appName = inject(APP_CONFIG).appName;
  private readonly panels = inject(GodsEyePanels);
  private readonly levels = inject(GodsEyeLevels);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly values = inject(GodsEyeValues);
  private readonly bivariate = inject(GodsEyeBivariate);
  private readonly overlays = inject(GodsEyeOverlays);

  /** The value column's heading of the table of a single-indicator map. */
  readonly valueLabel = $localize`:Heading of the value column in the table of the map@@godsEye.table.value:Value`;
  /** Plural nouns for the feature table of an overlay ("12 points", "Filter points by name"). */
  readonly pointsLabel = $localize`:Plural noun for the rows of an overlay of points in its table@@godsEye.table.points:points`;
  readonly areasLabel = $localize`:Plural noun for the rows of an overlay of areas in its table@@godsEye.table.areas:areas`;

  /** A place's name, for what the map says to screen readers. */
  readonly placeName = (id: string): string | undefined => this.placeNames.known(id);
  /** What rank 1 means for the mapped indicator (ADR-0015). */
  /** What the map and table's ranks follow: none for a total (ADR-0097). */
  readonly ranksBy = computed(() => rankDirection(this.values.scaleIndicator()));
  readonly rankOrder = computed(() => rankOrder(this.ranksBy()));

  /**
   * What the table's "Details" buttons open (ADR-0084): the mapped indicator in the period shown, only for published
   * values on a one-indicator map (never a value view's or a two-indicator map's).
   */
  readonly details = computed<GeoValueDetails | null>(() => {
    const option = this.choice.option();
    const period = this.values.selectedPeriod();
    return option && period && !this.bivariate.classes() && this.values.viewed()?.computed === false
      ? { datasetId: option.dataset.id, indicatorId: option.indicator.id, period }
      : null;
  });

  /** Every place of the filled level with the mapped value, its rank and the source's flag (built only when shown). */
  readonly tableRows = computed<GeoValueRow[]>(() => {
    const level = this.boundaries.fillLevel();
    if (!this.panels.tableOpen() || !level) {
      return [];
    }
    const option = this.choice.option();
    const viewed = this.values.viewed();
    const values = this.values.shownValues();
    // Coverage gaps ("none mapped", ADR-0027) and small groups (ADR-0103) get no rank.
    const ranks = new Map(
      rankedPlaceIds(rankedValues(this.values.measured()), this.ranksBy()).map((id, i) => [
        id,
        i + 1,
      ]),
    );
    const fine = level === this.levels.fineLevel();
    // Bivariate map: the second indicator's value and flag, and what each place's colour means.
    const bivariate = this.bivariate.classes();
    const colors = this.bivariate.colors();
    const second = this.choice.compareOption();
    const values2 = this.bivariate.compareValues();
    const index2 = valueOf(this.bivariate.compareIndex);
    const period2 = this.bivariate.comparePeriod();
    const flagOf2 = (id: string) =>
      second && index2 && period2 && index2.datasetId === second.dataset.id
        ? valueFlag(second.dataset, index2.flag(second.indicator.id, id, period2))
        : null;
    return this.geography.atLevel(level).map((e) => {
      const cell = bivariate?.cells.get(e.id);
      return {
        id: e.id,
        name: e.name,
        detail: fine ? this.geography.entity(e.parentId)?.name : undefined,
        value: values.get(e.id) ?? null,
        rank: ranks.get(e.id) ?? null,
        flag: viewed?.flag(e.id) ?? null,
        ...(bivariate && option && second
          ? {
              value2: values2.get(e.id) ?? null,
              flag2: flagOf2(e.id),
              colour:
                cell === undefined
                  ? null
                  : {
                      text: bivariateCellText(cell, option.indicator.name, second.indicator.name),
                      short: bivariateCellShort(cell),
                      swatch: colors[cell],
                    },
            }
          : {}),
      };
    });
  });
  /** The second indicator's column of a bivariate map's table (null on a single-indicator map). */
  readonly tableSecond = computed<SecondValue | null>(() => {
    const second = this.choice.compareOption();
    return this.bivariate.classes() && second
      ? {
          label: this.bivariate.bivariateLabels().y,
          colourHeading: $localize`:Under the table's "Map colour" heading on a bivariate map, the two indicators in the order of "high / low"@@godsEye.table.thirds:(thirds: ${this.choice.option()?.indicator.name ?? ''}:first: / ${second.indicator.name}:second:)`,
          unit: second.indicator.unit,
          decimals: second.indicator.decimals,
        }
      : null;
  });
  readonly tableExportContext = computed(() => {
    const o = this.choice.option();
    const second = this.tableSecond() ? this.choice.compareOption() : undefined;
    const part = (x: NonNullable<typeof o>, period: string | undefined) =>
      `${x.dataset.title}; ${x.indicator.name}; ${formatPeriod(period)}; ${this.catalog
        .sources(x.dataset.sourceIds)
        .map((s) => s.attribution)
        .join(' | ')}`;
    return o
      ? [
          part(o, this.values.selectedPeriod()),
          ...(second ? [part(second, this.bivariate.comparePeriod())] : []),
        ].join(' || ')
      : '';
  });
  /** Credits of the table's CSV (ADR-0025): the mapped indicator, and the second one on a bivariate map. */
  readonly tableNotes = computed(() => {
    const level = this.boundaries.fillLevel();
    const credit = (o: ReturnType<typeof this.choice.option>) =>
      o
        ? datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
            appName: this.appName,
            indicatorIds: [o.indicator.id],
            levels: level ? [level] : undefined,
            levelName: (l: GeoLevel) => this.levels.levelName(l),
          })
        : null;
    return [
      ...(this.values.viewed()?.notes ?? []),
      ...creditLines(
        credits(
          [
            credit(this.choice.option()),
            this.tableSecond() ? credit(this.choice.compareOption()) : null,
          ],
          this.appName,
        ),
      ),
    ];
  });

  /** Each active overlay's features the map draws (its year, the kinds not switched off) with its tooltips' properties. */
  readonly overlayTables = computed<OverlayTable[]>(() =>
    !this.panels.tableOpen()
      ? []
      : this.overlays
          .overlayEntries()
          .filter((e) => e.active)
          .map((e) => {
            const shown = shownProperties(e);
            const drawn = drawnTest(yearFilter(e.info, e.year), hiddenKinds(e.info, e.hidden));
            return {
              info: e.info,
              tiled: e.fromTiles,
              failed: e.state === 'failed',
              kindsShown: kindsShownText(e),
              columns: shown.map((p) => p.name),
              rows:
                typeof e.state === 'object'
                  ? e.state.features
                      .filter((f) => !drawn || drawn(f))
                      .map((f) => ({
                        id: f.id,
                        name: String(f.properties.name ?? f.id),
                        cells: shown.map((p) => propertyText(e.info, p, f.properties[p.id])),
                      }))
                  : null,
            };
          }),
  );
}
