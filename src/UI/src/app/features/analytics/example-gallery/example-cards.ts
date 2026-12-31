import { GapsTemplate } from '../../../core/config/country-content.constants';
import { IconName } from '../../../core/config/icons.constants';
import { IndicatorDefinition, indicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { themeIcon } from '../correlation/correlation-icons';
import { CORRELATION_THEME_LABELS, OTHER_THEME_LABEL } from '../correlation/correlation-themes';

/** The query parameters an example sets; null clears a key, so the tab uses its default. */
export type LinkParams = Readonly<Record<string, string | null>>;

/** What the cards need of an example, whichever tab it opens. */
export type ExampleTemplate = Pick<
  GapsTemplate,
  'id' | 'title' | 'question' | 'indicator' | 'level' | 'theme'
>;

/** What the note under a tab's controls says about the example being shown. */
export type ExampleText = Pick<GapsTemplate, 'id' | 'title' | 'question' | 'lookFor' | 'caveats'>;

/** A card of a tab's gallery: the example, its link and the words around its title. */
export interface ExampleCard<
  T extends ExampleTemplate = ExampleTemplate,
  P extends LinkParams = LinkParams,
> {
  readonly template: T;
  readonly params: P;
  readonly themeLabel: string;
  readonly themeIcon: IconName;
  /** The indicator's name in the catalog. */
  readonly indicatorName: string;
  /** The level's plural ("Counties"). */
  readonly levelLabel: string;
  /** What else it opens ("Catching up"); absent: nothing to say. */
  readonly badge?: string;
}

/** The gallery's cards, in the examples' order. */
export function exampleCards<T extends ExampleTemplate, P extends LinkParams>(
  templates: readonly T[],
  paramsOf: (template: T) => P,
  indicatorOf: (template: T) => IndicatorDefinition | undefined,
  levelLabel: (level: GeoLevel) => string,
): ExampleCard<T, P>[] {
  return templates.map((template) => ({
    template,
    params: paramsOf(template),
    themeLabel: template.theme ? CORRELATION_THEME_LABELS[template.theme] : OTHER_THEME_LABEL,
    themeIcon: themeIcon(template.theme ?? 'other'),
    indicatorName: indicatorOf(template)?.name ?? indicatorKey(template.indicator),
    levelLabel: levelLabel(template.level),
  }));
}

/** The example a tab's notes are about. */
export interface ShownExample<T> {
  readonly template: T;
  /** Its id while the view is the example (its card is marked); null: the reader has changed the view since. */
  readonly activeId: string | null;
  /** The link back to the example as written; null while the view is it. */
  readonly back: LinkParams | null;
}

/**
 * The example whose notes a view keeps: the one it is (`exact`), else one about the same thing (`about`: each tab's
 * own rule), of the view's level when there is one. Many notes ask the reader to move the period, the level or the
 * measure, so they stay while the subject does.
 */
export function shownExample<T extends Pick<ExampleTemplate, 'id' | 'level'>>(
  templates: readonly T[],
  exact: T | undefined,
  about: (template: T) => boolean,
  level: string | null,
  paramsOf: (template: T) => LinkParams,
): ShownExample<T> | null {
  if (exact) {
    return { template: exact, activeId: exact.id, back: null };
  }
  const same = templates.filter(about);
  const template = same.find((t) => t.level === level) ?? same[0];
  return template ? { template, activeId: null, back: paramsOf(template) } : null;
}
