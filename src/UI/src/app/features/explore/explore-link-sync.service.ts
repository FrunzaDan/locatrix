import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { exploreQuery, parseDraw, parseTab, tabQuery } from '../../shared/url/explore-url-state';
import { formatPeriod } from '../../core/i18n/format';
import { settledFor } from '../../core/stores/resource-value';
import { lowerFirst } from '../../core/i18n/text';
import { valueViewNotice, valueViewQuery } from '../../shared/url/value-view-url';
import { ExploreDraw } from './draw/explore-draw.service';
import { ExploreMap } from './explore-map.service';
import { ExploreQuery } from './explore-query.service';
import { ExploreSelection } from './explore-selection.service';
import { ExploreValues } from './explore-values.service';
import { ExploreWords } from './explore-words.service';
import { ExploreSwipe } from './swipe/explore-swipe.service';

/**
 * Keeps the URL equal to the view shown: once the data has loaded the page judges the opening link (a notice for each
 * part it could not use) and rewrites the URL in place, so "Copy link" reopens exactly this view.
 */
@Injectable()
export class ExploreLinkSync {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly query = inject(ExploreQuery);
  private readonly selection = inject(ExploreSelection);
  private readonly values = inject(ExploreValues);
  private readonly words = inject(ExploreWords);
  private readonly layers = inject(ExploreMap);
  private readonly swipe = inject(ExploreSwipe);
  private readonly draw = inject(ExploreDraw);

  /** Parts of the opening link that could not be used, judged once its data has loaded; cleared when dismissed. */
  readonly linkNotices = signal<readonly string[]>([]);
  private linkChecked = false;

  /** Everything the opening link names has loaded (or failed), so the URL may be judged and rewritten. */
  private readonly ready = computed(() => {
    if (!this.catalog.catalog() || this.geography.entities().length === 0) {
      return false;
    }
    const option = this.selection.option();
    return (
      !option ||
      (settledFor(option.dataset.id, this.selection.outline, this.selection.index) &&
        !this.values.viewExtra.isLoading())
    );
  });

  constructor() {
    // Once the data has loaded: judge the opening link (once), then keep the URL equal to the view shown.
    effect(() => {
      if (!this.ready() || this.query.leaving()) {
        return;
      }
      const selection = this.selection;
      const link = this.query.link;
      const option = selection.option();
      const params = exploreQuery({
        dataset: option?.dataset.id ?? null,
        indicator: option?.indicator.id ?? null,
        level: selection.mapLevel(),
        period: selection.selectedPeriod() ?? null,
        place: selection.selectedId(),
        category: selection.categoryShown(),
        tab: tabQuery(selection.tabShown()),
      });
      const values = valueViewQuery(this.values.valueView());
      // The swipe map (ADR-0080): nothing while it is off, so links without it stay as they were.
      const swipe = this.swipe.queryParams();
      const draw = this.draw.queryValue();
      // Also when the link changes, so a late echo of an earlier write is corrected to the view shown.
      link.place();
      link.period();
      link.category();
      link.tab();
      link.swipe();
      link.split();
      link.draw();
      untracked(() => {
        if (!this.linkChecked) {
          this.linkChecked = true;
          this.linkNotices.set(this.checkLink());
          const place = selection.selectedId();
          if (place && selection.isFine()) {
            this.layers.pendingFit.set(place);
          }
        }
        this.query.write({ ...params, ...values, ...swipe, draw });
      });
    });
  }

  dismissNotices(): void {
    this.linkNotices.set([]);
  }

  /**
   * Compares the link's parameters (`dataset`, `indicator`, `level`, `period`, `place`, `category`, `tab`, `draw`) with what
   * the page shows. Runs once, when its data has loaded and before the URL is rewritten, so each fallback is said in words. The indicator
   * is judged against the catalog's indicators of the category shown.
   */
  private checkLink(): string[] {
    const selection = this.selection;
    const link = this.query.link;
    const coarse = selection.coarseLevel();
    const options = this.catalog.indicatorOptions();
    if (!coarse || options.length === 0) {
      return [];
    }
    const notices: string[] = [];
    const dataset = link.dataset();
    const indicator = link.indicator();
    const category = link.category();
    if (category && !this.catalog.resolveCategory(category)) {
      notices.push(
        $localize`:Link notice; the category from the link is not one of the catalog's@@places.explore.noticeBadCategory:“${category}:category:” is not a category; showing all categories.`,
      );
    }
    const fromQuery = dataset && indicator ? `${dataset}/${indicator}` : null;
    const shown =
      fromQuery && selection.mappableKeys().includes(fromQuery)
        ? fromQuery
        : selection.defaultKey();
    const shownName = this.catalog.indicatorOption(parseIndicatorKey(shown ?? ''))?.indicator.name;
    const instead = shownName
      ? $localize`:Ends a link notice, after a semicolon; name is the indicator shown instead@@places.explore.noticeShowing:; showing ${shownName}:name:`
      : '';
    if (fromQuery && fromQuery !== shown) {
      notices.push(
        $localize`:Link notice; key is the dataset/indicator from the link, instead is the ending "; showing …" or nothing@@places.explore.noticeNotMappable:“${fromQuery}:key:” is not an indicator that can be mapped here${instead}:instead:.`,
      );
    } else if (!fromQuery && (dataset || indicator)) {
      notices.push(
        dataset
          ? $localize`:Link notice; instead is the ending "; showing …" or nothing@@places.explore.noticeNoIndicator:The link names the dataset “${dataset}:dataset:” but no indicator${instead}:instead:.`
          : $localize`:Link notice; instead is the ending "; showing …" or nothing@@places.explore.noticeNoDataset:The link names the indicator “${indicator}:indicator:” but no dataset${instead}:instead:.`,
      );
    }
    const level = link.level();
    if (level && !selection.boundaryLevels().some((l) => l === level)) {
      const shownLevel = selection.levelName(selection.mapLevel());
      notices.push(
        $localize`:Link notice; level is the level from the link, shown is the level name shown instead, e.g. County@@places.explore.noticeNotLevel:“${level}:level:” is not a map level; showing ${shownLevel}:shown:.`,
      );
    } else if (level && shown) {
      // A level the shown dataset is not published at (municipalities, or regions above the counties).
      const option = this.catalog.indicatorOption(parseIndicatorKey(shown));
      if (option && !option.dataset.geoLevels.includes(level as GeoLevel)) {
        const name = option.indicator.name;
        const fineName = lowerFirst(selection.levelName(level as GeoLevel));
        const shownLevel = selection.levelName(selection.mapLevel());
        notices.push(
          $localize`:Link notice; level is the fine level in lower case, shown the level name shown instead, e.g. County@@places.explore.noticeNoFineValues:${name}:indicator: has no values by ${fineName}:level:; showing ${shownLevel}:shown:.`,
        );
      }
    }
    // The period of another indicator than the link's is not judged: the indicator's notice says enough. Nor is one at a
    // level with no values at all: the words under the level switch say so.
    const period = link.period();
    const option = selection.option();
    const shownPeriod = selection.selectedPeriod();
    if (
      period &&
      option &&
      (!fromQuery || fromQuery === shown) &&
      period !== shownPeriod &&
      !selection.levelInstead()
    ) {
      const name = option.indicator.name;
      notices.push(
        shownPeriod
          ? $localize`:Link notice; the indicator has no values for the period from the link; shown is the period shown instead, e.g. 2024@@places.explore.noticeBadPeriod:${name}:indicator: has no values for “${period}:period:”; showing ${formatPeriod(shownPeriod)}:shown:.`
          : $localize`:Link notice; the indicator has no values for the period from the link, nor for any other@@places.explore.noticeBadPeriodNone:${name}:indicator: has no values for “${period}:period:”.`,
      );
    }
    // A former id (ADR-0023) selects its place silently; the URL is then rewritten to the current id.
    const place = link.place();
    if (place && selection.selectedId() !== this.geography.currentId(place)) {
      const entity = this.geography.entity(this.geography.currentId(place));
      const levelNoun = this.words.levelNoun();
      notices.push(
        entity
          ? $localize`:Link notice; the place from the link is not at the level the map shows; level is a level name in lower case, e.g. county@@places.explore.noticePlaceLevel:${entity.name}:place: is not on the map by ${levelNoun}:level:; no place is selected.`
          : $localize`:Link notice; the place from the link is unknown@@places.explore.noticeBadPlace:“${place}:place:” is not a place on this map.`,
      );
    }
    const askedTab = link.tab();
    if (askedTab) {
      if (!parseTab(askedTab).ok) {
        notices.push(
          $localize`:Link notice; the tab from the link is not one of the tabs under the map@@places.explore.noticeBadTab:“${askedTab}:tab:” is not a tab; showing the ranking.`,
        );
      } else if (askedTab === 'uat' && selection.tabShown() !== 'uat') {
        notices.push(
          $localize`:Link notice; the drill-down tab needs a selected place@@places.explore.noticeTabNeedsPlace:The tab with what is inside a place needs a selected place; showing the ranking.`,
        );
      }
    }
    const values = valueViewNotice(
      { values: link.values(), from: link.from(), pop: link.pop() },
      this.values.valueView(),
      this.values.viewOptions(),
      option?.indicator.name ?? '',
    );
    if (values) {
      notices.push(values);
    }
    const askedDraw = link.draw();
    if (!parseDraw(askedDraw).ok) {
      notices.push(
        $localize`:Link notice; the way of drawing the map from the link is not one of the two@@exploreUx.draw.noticeBadDraw:“${askedDraw}:draw:” is not a way to draw the map; showing areas.`,
      );
    }
    const swipe = this.swipe.linkNotice();
    return swipe ? [...notices, swipe] : notices;
  }
}
