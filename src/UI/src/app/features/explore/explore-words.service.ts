import { computed, inject, Injectable } from '@angular/core';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { datasetLink } from '../../shared/url/app-links';
import { formatPeriod } from '../../core/i18n/format';
import { rankOrder } from '../../shared/analytics/insights';
import { kindLabel, withKindLabel } from '../../core/data/indicator-kind';
import { listInWords, lowerFirst } from '../../core/i18n/text';
import { emptyLevelText } from '../../shared/map/map-levels';
import { ExploreSelection } from './explore-selection.service';
import { ExploreValues } from './explore-values.service';
import { rankDirection } from '../../shared/indicators/indicator-traits';

/**
 * The page's words: level and place names in a sentence, the subtitle, labels of the map, the tabs and the legend.
 * Level names and plurals come from the catalog (`CatalogStore.levelName`, `levelPlural`), never from here.
 */
@Injectable()
export class ExploreWords {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly selection = inject(ExploreSelection);
  private readonly values = inject(ExploreValues);

  /** Why a level is greyed out, in words under the filters (a disabled option shows no tooltip and takes no focus). */
  readonly levelHint = computed(() => {
    const options = this.selection.levelOptions();
    const level = listInWords(
      options.filter((l) => !l.disabled).map((l) => lowerFirst(this.selection.levelName(l.id))),
    );
    if (!level || !options.some((l) => l.disabled)) {
      return null;
    }
    const option = this.selection.option();
    if (option && this.selection.levelInstead()) {
      return emptyLevelText(option.indicator.name, this.levelNoun(), level);
    }
    // The indicator may have fewer levels than its dataset.
    return options.some((l) => l.disabled && option?.dataset.geoLevels.includes(l.id))
      ? $localize`:Under the level switch when the indicator has no values at some of its dataset's levels; level is one or more level names in lower case, e.g. development region@@places.explore.levelHintIndicator:This indicator has values by ${level}:level: only.`
      : $localize`:Under the level switch when the finer level is greyed out; level is the coarse level in lower case, e.g. county@@places.explore.levelHint:This dataset is published by ${level}:level: only.`;
  });
  /** The button under {@link levelHint} that leaves an empty level; null when the level shown has values. */
  readonly levelInsteadLabel = computed(() => {
    const instead = this.selection.levelInstead();
    const level = lowerFirst(this.selection.levelName(instead));
    return instead
      ? $localize`:Button that maps an indicator by a level where it has values; level is a level name in lower case, e.g. development region@@places.explore.showByLevel:Show by ${level}:level:`
      : null;
  });

  readonly periodLabel = computed(() => formatPeriod(this.selection.selectedPeriod()));
  /** What rank 1 means for the mapped indicator (ADR-0015). */
  readonly rankOrder = computed(() => rankOrder(rankDirection(this.values.scaleIndicator())));
  /** The value column's note in the tables: the view's label and "Modelled (RCP4.5)" (ADR-0041); null when neither. */
  tableNote(viewLabel: string | null | undefined): string | null {
    return withKindLabel(viewLabel ?? '', this.selection.option()?.indicator) || null;
  }
  /** "Modelled (RCP4.5)" under each value in the map's tooltip; null for an observed indicator (ADR-0041). */
  readonly kindNote = computed(() => kindLabel(this.selection.option()?.indicator));
  readonly legendTitle = computed(() => {
    const o = this.selection.option();
    const label = this.values.viewed()?.label;
    const fixed = this.values.scaleRange()?.label;
    return o
      ? withKindLabel(
          [
            o.indicator.name,
            this.periodLabel(),
            ...(label ? [label] : []),
            ...(fixed ? [fixed] : []),
          ].join(', '),
          o.indicator,
        )
      : '';
  });
  /** The indicator's name, with a computed view's label ("Population, % change 2020–2024 (computed)"). */
  readonly valueName = computed(() => {
    const label = this.values.viewed()?.label;
    const name = this.selection.option()?.indicator.name ?? '';
    return label ? `${name}, ${label}` : name;
  });
  readonly levelNoun = computed(() =>
    lowerFirst(this.selection.levelName(this.selection.mapLevel())),
  );
  /** "Counties", "Municipalities": the map level's plural name, for the ranking table. */
  readonly placesLabel = computed(() => this.catalog.levelPlural(this.selection.mapLevel()));
  /** The fine level's plural name and the coarse level's name in a sentence, for the drill-down table. */
  readonly finePlural = computed(() => this.catalog.levelPlural(this.selection.fineLevel()));
  /** The same inside a sentence ("municipalities"): the tables' counts and filter labels. */
  readonly placesNoun = computed(() => lowerFirst(this.placesLabel()));
  readonly fineNoun = computed(() => lowerFirst(this.finePlural()));
  readonly fineNounOne = computed(() =>
    lowerFirst(this.selection.levelName(this.selection.fineLevel())),
  );
  readonly coarseNoun = computed(() =>
    lowerFirst(this.selection.levelName(this.selection.coarseLevel())),
  );
  /** "by county or, where the data exists, by municipality (UAT)", from the catalog's boundary levels. */
  readonly subtitle = computed(() => {
    const by = (l: GeoLevel) => {
      const level = lowerFirst(this.selection.levelName(l));
      return $localize`:Part of the Explore subtitle, e.g. by county; level is a level name in lower case@@places.explore.byLevel:by ${level}:level:`;
    };
    // The coarse level first, then the others where the data exists (regions above it, municipalities below).
    const { coarse: main, fine: below, extra } = this.selection.mapLevels();
    const coarse = main ? by(main) : undefined;
    const fine = orInWords([...extra, ...(below ? [below] : [])].map(by));
    const where = coarse
      ? fine
        ? $localize`:Part of the Explore subtitle; coarse and fine are e.g. by county and by municipality@@places.explore.byLevels:${coarse}:coarse: or, where the data exists, ${fine}:fine:`
        : coarse
      : $localize`:Part of the Explore subtitle when the catalog has no boundary level@@places.explore.byPlace:by place`;
    return $localize`:Subtitle of the Explore page; where is e.g. by county or, where the data exists, by municipality@@places.explore.subtitle:Choose an indicator and a period to map it ${where}:where:. Select a place for its trend.`;
  });
  /** What the map says to screen readers: "Choropleth map of Population by county". */
  readonly mapLabel = computed(() => {
    const name =
      this.selection.option()?.indicator?.name ??
      $localize`:Stands in for the indicator name in the map's accessible name@@places.explore.mapLabelIndicator:indicator`;
    const level = this.levelNoun();
    return $localize`:Accessible name of the map; level is a level name in lower case@@places.explore.mapLabel:Choropleth map of ${name}:indicator: by ${level}:level:`;
  });
  /**
   * The drill-down tab and table: "Municipalities in Cluj", or before a county is chosen "Municipalities (select a
   * county)".
   */
  readonly drillLabel = computed(() => {
    const plural = this.finePlural();
    const county = this.selectedCountyName();
    const coarse = this.coarseNoun();
    return county
      ? $localize`:Tab of the fine places inside the selected place, e.g. Municipalities in Cluj@@places.explore.drillIn:${plural}:places: in ${county}:place:`
      : $localize`:Disabled tab of the fine places before a place is selected; level is the coarse level in lower case, e.g. county@@places.explore.drillSelect:${plural}:places: (select a ${coarse}:level:)`;
  });
  readonly selectedCountyName = computed(
    () => this.geography.entity(this.selection.selectedId())?.name ?? '',
  );

  /** The indicator shown, for the links that open it on other pages. */
  readonly indicatorRef = computed(() => {
    const o = this.selection.option();
    return o ? { datasetId: o.dataset.id, indicatorId: o.indicator.id } : null;
  });
  readonly datasetPage = computed(() => {
    const o = this.selection.option();
    return datasetLink(o?.dataset.id ?? '', o?.indicator.id);
  });
}

/** "a", "a or b", "a, b or c". */
function orInWords(items: readonly string[]): string {
  if (items.length < 2) {
    return items[0] ?? '';
  }
  const first = items.slice(0, -1).join(', ');
  const last = items.at(-1);
  return $localize`:Alternatives in words, e.g. by development region or by municipality; first is one or more items joined by commas@@places.explore.listOr:${first}:first: or ${last}:last:`;
}
