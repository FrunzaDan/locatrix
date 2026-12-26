import { IconName } from '../../../core/config/icons.constants';
import { CorrelationTheme } from '../../../core/config/country-content.constants';
import { categoryIcon } from '../../../shared/indicators/data-icons';

/**
 * Icons and small pure helpers of the correlation tabs (UX wave 2). Icons are decoration next to words (`aria-hidden`),
 * never the only label; none of them says better or worse.
 */

/**
 * The catalog category whose picture each example theme borrows, so a theme chip shows the same icon as its datasets
 * elsewhere; null for a theme that is not a kind of data (two sources counting the same thing, hard questions).
 */
export const THEME_CATEGORIES: Readonly<Record<CorrelationTheme, string | null>> = {
  people: 'demographics',
  health: 'health',
  education: 'education',
  economy: 'economy',
  'public-money': 'public-money',
  'housing-environment': 'housing',
  'safety-justice': 'safety',
  civic: 'civic',
  'two-sources': null,
  'hard-questions': null,
};

/** Two sources counting the same thing: two arrows facing each other. */
export const TWO_SOURCES_ICON: IconName = 'compare_arrows';

/** Hard questions (wave 19): a question mark, like the examples' own summary. */
export const HARD_QUESTIONS_ICON: IconName = 'help';

/** The icon of each theme that is not a kind of data (its category is null). */
const THEME_OWN_ICONS: Readonly<Partial<Record<CorrelationTheme, IconName>>> = {
  'two-sources': TWO_SOURCES_ICON,
  'hard-questions': HARD_QUESTIONS_ICON,
};

/** The icon of an example theme (`other`, or an unknown id: the catalog's fallback icon). */
export function themeIcon(theme: string): IconName {
  if (!Object.hasOwn(THEME_CATEGORIES, theme)) {
    return categoryIcon(null);
  }
  const category = THEME_CATEGORIES[theme as CorrelationTheme];
  return category === null
    ? (THEME_OWN_ICONS[theme as CorrelationTheme] ?? categoryIcon(null))
    : categoryIcon(category);
}

/** The statistics the correlation tabs show, each with its icon. */
export type CorrelationStat = 'r' | 'partial' | 'r2' | 'rho' | 'n';

export const STAT_ICONS: Readonly<Record<CorrelationStat, IconName>> = {
  // Pearson r: how the dots line up.
  r: 'scatter_plot',
  // Partial r: X and Y with Z held fixed (a slider set).
  partial: 'tune',
  // R²: the share of Y's spread the fit accounts for.
  r2: 'pie_chart',
  // Spearman ρ: ranks.
  rho: 'leaderboard',
  // n: the places counted.
  n: 'location_on',
};

/**
 * Where a correlation coefficient sits on its scale from −1 (left) to +1 (right), in percent of the scale's width
 * (0 at the middle is 50). Values past the ends are clamped; null for a coefficient that is not a number.
 */
export function coefficientPercent(r: number | null | undefined): number | null {
  if (r == null || !Number.isFinite(r)) {
    return null;
  }
  return (Math.max(-1, Math.min(1, r)) + 1) * 50;
}

/**
 * The examples gallery's fold (UX wave 2): `closed` (body not drawn, `<details>` closed), `open` (drawn and unfolded),
 * `closing` (still drawn and the `<details>` still open while the body folds up; removed when the fold ends).
 */
export type FoldState = 'closed' | 'open' | 'closing';

/**
 * What happens to the fold: `summary` (the user pressed the summary: click, Enter or Space), `opened` / `closed` (the
 * `<details>` reports that state, e.g. a script or find-in-page opened it), `done` (an example was chosen, or Escape), `folded`
 * (the closing fold ended).
 */
export type FoldEvent = 'summary' | 'opened' | 'closed' | 'done' | 'folded';

/** The fold's next state. Under reduced motion a close is at once (no `closing`). */
export function foldStep(state: FoldState, event: FoldEvent, reducedMotion: boolean): FoldState {
  switch (event) {
    case 'summary':
      if (state === 'open') {
        return reducedMotion ? 'closed' : 'closing';
      }
      return 'open';
    case 'done':
      return state === 'open' ? foldStep(state, 'summary', reducedMotion) : state;
    case 'opened':
      // Our own open or close is reported after it: only a closed fold follows the element.
      return state === 'closed' ? 'open' : state;
    case 'closed':
      return 'closed';
    case 'folded':
      return state === 'closing' ? 'closed' : state;
  }
}
