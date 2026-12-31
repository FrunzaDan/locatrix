import { GapsTemplate } from '../../../core/config/country-content.constants';
import { IconName } from '../../../core/config/icons.constants';
import { DatasetInfo, IndicatorDefinition, indicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { ratioBasis } from '../../../shared/analytics/inequality';
import { isRanked } from '../../../shared/indicators/indicator-traits';
import { ON } from '../analytics-url-state.constants';
import {
  ExampleCard,
  exampleCards,
  ShownExample,
  shownExample,
} from '../example-gallery/example-cards';
import { GapsQuery, GapsUrlState } from '../gaps-url-state';
import { changeModes, offeredMeasures } from './gaps-measures';

/**
 * The Gaps tab's examples (wave 21, ADR-0070): which ones the catalog can show, the link of each, the cards of the
 * gallery and the one the current view is. Pure functions over `ContentStore.gapsTemplates`.
 */

/** The keys an example sets: not `gtheme`, the gallery's own filter, which an example keeps as it is. */
export type ExampleParams = Record<Exclude<keyof GapsQuery, 'gtheme'>, string | null>;

/**
 * The query parameters an example sets: all of the tab's keys (a key it leaves out is cleared: the tab's default). An
 * example is unweighted (each place once): it clears `gapw` (wave 22).
 */
export function gapsTemplateParams(template: GapsTemplate): ExampleParams {
  const catchUp = !!template.catchUp;
  return {
    gapind: indicatorKey(template.indicator),
    gaplevel: template.level,
    gapmeasure: template.measure ?? null,
    gapperiod: template.period ?? null,
    gapcatch: catchUp ? ON : null,
    gapfrom: catchUp ? (template.from ?? null) : null,
    gapchange: catchUp ? (template.change ?? null) : null,
    gapw: null,
  };
}

/**
 * The examples the tab can open as they are: the indicator is in the catalog and ranked (ADR-0048; the build checks
 * this too), its dataset is published at the example's level, which is one the tab offers (`levels`), and every
 * period, measure and change the example names is one the indicator has. Any other is hidden rather than opened with
 * a fallback.
 */
export function availableGapsTemplates(
  templates: readonly GapsTemplate[],
  datasets: readonly DatasetInfo[],
  levels: readonly GeoLevel[],
): GapsTemplate[] {
  return templates.filter((t) => {
    const dataset = datasets.find((d) => d.id === t.indicator.datasetId);
    const indicator = dataset?.indicators.find((i) => i.id === t.indicator.indicatorId);
    if (!dataset || !indicator || !isRanked(indicator)) {
      return false;
    }
    const periods = dataset.periods;
    return (
      levels.includes(t.level) &&
      dataset.geoLevels.includes(t.level) &&
      (!t.period || periods.includes(t.period)) &&
      (!t.from || (periods.includes(t.from) && periods.at(-1) !== t.from)) &&
      (!t.measure || offeredMeasures(ratioBasis(indicator)).includes(t.measure)) &&
      (!t.change || changeModes(indicator).includes(t.change))
    );
  });
}

/**
 * The example the view is: the same indicator, level and catching up (open or closed), and every other key the
 * example names (measure, Lorenz period, start, change) as it names it. A key it leaves out may be anything: the example
 * opened it at the tab's default, and the reader may move it without leaving the example. Weighted by population, the
 * view is no example: what to look for was written for each place counted once.
 */
export function matchingGapsTemplate(
  templates: readonly GapsTemplate[],
  state: GapsUrlState,
): GapsTemplate | undefined {
  const same = (named: string | undefined, value: string | null) => !named || named === value;
  return templates.find(
    (t) =>
      indicatorKey(t.indicator) === state.indicator &&
      t.level === state.level &&
      !state.weighted &&
      !!t.catchUp === state.catchUp &&
      same(t.measure, state.measure) &&
      same(t.period, state.period) &&
      same(t.from, state.from) &&
      same(t.change, state.change),
  );
}

/** A card of the Gaps gallery. */
export type GapsCard = ExampleCard<GapsTemplate, ExampleParams>;

/** The theme (catalog category id) a card is filtered by; examples without one are "other". */
export function cardTheme(card: Pick<GapsCard, 'template'>): string {
  return card.template.theme ?? 'other';
}

/** The theme chips of a gallery: each category the examples use, once, in the examples' order, with its count. */
export function gapsThemes(
  cards: readonly GapsCard[],
): { id: string; label: string; icon: IconName; count: number }[] {
  const themes = new Map<string, { id: string; label: string; icon: IconName; count: number }>();
  for (const card of cards) {
    const id = cardTheme(card);
    const known = themes.get(id);
    if (known) {
      known.count++;
    } else {
      themes.set(id, { id, label: card.themeLabel, icon: card.themeIcon, count: 1 });
    }
  }
  return [...themes.values()];
}

/** The cards of one theme; every card for null. */
export function cardsOfTheme(cards: readonly GapsCard[], theme: string | null): GapsCard[] {
  return theme === null ? [...cards] : cards.filter((c) => cardTheme(c) === theme);
}

const CATCH_UP_BADGE = $localize`:Badge of a Gaps example that opens the catching-up scatter@@gaps.gallery.badgeCatchUp:Catching up`;

/** The gallery's cards, in the examples' order. */
export function gapsCards(
  templates: readonly GapsTemplate[],
  indicatorOf: (template: GapsTemplate) => IndicatorDefinition | undefined,
  levelLabel: (level: GeoLevel) => string,
): GapsCard[] {
  return exampleCards(templates, gapsTemplateParams, indicatorOf, levelLabel).map((card) =>
    card.template.catchUp ? { ...card, badge: CATCH_UP_BADGE } : card,
  );
}

/** The example whose notes the view keeps: about the same indicator, whatever the level, measure, periods, kind of change
 * and weighting. */
export function shownGapsExample(
  templates: readonly GapsTemplate[],
  state: GapsUrlState,
): ShownExample<GapsTemplate> | null {
  return shownExample(
    templates,
    matchingGapsTemplate(templates, state),
    (t) => indicatorKey(t.indicator) === state.indicator,
    state.level,
    gapsTemplateParams,
  );
}
