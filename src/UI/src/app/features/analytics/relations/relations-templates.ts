import { RelationsTemplate } from '../../../core/config/country-content.constants';
import { indicatorKey, IndicatorOption } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { inRelations } from '../../../shared/analytics/analytics-questions';
import { mayCombine } from '../../../shared/indicators/indicator-traits';
import { ShownExample, shownExample } from '../example-gallery/example-cards';
import {
  MAX_EXPLAIN,
  RelationsQuery,
  relationsParams,
  RelationsUrlState,
} from '../relations-url-state';
import { PreparedRelations } from './relations-data';

/**
 * The Relations tab's examples (ADR-0145): which ones the tab can open, the link of each and the one the current view
 * is. Pure functions over `ContentStore.relationsTemplates`.
 */

/** The state an example opens: every option it does not name at the tab's default. */
function stateOf(template: RelationsTemplate): RelationsUrlState {
  const explain = template.mode === 'explain';
  const key = indicatorKey(template.indicator);
  return {
    mode: template.mode,
    level: template.level,
    indicator: explain ? null : key,
    categories: explain ? null : (template.categories ?? null),
    grades: null,
    sort: 'rho',
    y: explain ? key : null,
    xs: explain ? (template.others ?? []).map(indicatorKey) : [],
    within: false,
    controls: false,
  };
}

/** The query parameters an example sets: all of the tab's keys. */
export function relationsTemplateParams(
  template: RelationsTemplate,
): Record<keyof RelationsQuery, string | null> {
  return relationsParams(stateOf(template));
}

/**
 * The examples the tab can open as they are: a level it offers (`levels`), every indicator in that level's file, no
 * pair that is never compared, one to {@link MAX_EXPLAIN} different indicators beside the main one, and categories the
 * level has. Only the file of the level on screen is read (`set`; the municipalities' is large): an example of another
 * level is judged by the build's own rule for that file ({@link inRelations}) on the catalog.
 */
export function availableRelationsTemplates(
  templates: readonly RelationsTemplate[],
  options: readonly IndicatorOption[],
  levels: readonly GeoLevel[],
  set: PreparedRelations | null,
): RelationsTemplate[] {
  const byKey = new Map(options.map((o) => [o.key, o]));
  return templates.filter((t) => {
    if (!levels.includes(t.level)) {
      return false;
    }
    const at = options.filter((o) => inRelations(o) && o.dataset.geoLevels.includes(t.level));
    const file = set?.artifact.level === t.level ? set : null;
    const inFile = file ? new Set(file.byKey.keys()) : new Set(at.map((o) => o.key));
    const { y, xs, indicator } = stateOf(t);
    const keys = [y, indicator, ...xs].filter((k): k is string => !!k);
    const categories = new Set(
      file ? file.indicators.map((p) => p.indicator.category) : at.map((o) => o.dataset.category),
    );
    return (
      keys.every((k) => inFile.has(k)) &&
      new Set(keys).size === keys.length &&
      (t.mode === 'with' || (xs.length > 0 && xs.length <= MAX_EXPLAIN)) &&
      mayCombine(keys.map((k) => byKey.get(k)?.indicator)) &&
      (t.categories ?? []).every((c) => categories.has(c))
    );
  });
}

function sameItems(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

/** Whether two states ask the same question: the mode, the main indicator and, several at once, the others. */
function sameSubject(a: RelationsUrlState, b: RelationsUrlState): boolean {
  return (
    a.mode === b.mode &&
    (a.mode === 'explain' ? a.y === b.y && sameItems(a.xs, b.xs) : a.indicator === b.indicator)
  );
}

/**
 * The example the view is: the same mode, level and indicators (the others in any order), and the example's categories
 * where it names some. The filter by grade, the sort and the boxes of Several at once may be anything.
 */
export function matchingRelationsTemplate(
  templates: readonly RelationsTemplate[],
  state: RelationsUrlState,
): RelationsTemplate | undefined {
  return templates.find((t) => {
    const example = stateOf(t);
    return (
      sameSubject(example, state) &&
      example.level === state.level &&
      (!example.categories || sameItems(example.categories, state.categories ?? []))
    );
  });
}

/** The example whose notes the view keeps: the same mode, main indicator and others, whatever the level, the categories
 * and the boxes. */
export function shownRelationsExample(
  templates: readonly RelationsTemplate[],
  state: RelationsUrlState,
): ShownExample<RelationsTemplate> | null {
  return shownExample(
    templates,
    matchingRelationsTemplate(templates, state),
    (t) => sameSubject(stateOf(t), state),
    state.level,
    relationsTemplateParams,
  );
}
