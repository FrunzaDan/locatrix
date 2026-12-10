import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';

/** The command palette's texts (UX wave 3, ADR-0079); the group names and counts keep the earlier search's ids. */

/** The accessible name of the palette's field and of the top bar's button that opens it. */
export const SEARCH_LABEL = $localize`:Accessible name of the search field and of the top bar button that opens it; the search finds places, data, categories, pages and the current page's tabs@@commandPalette.search.label:Search places, data and pages`;
export const RESULTS_LABEL = $localize`:Accessible name of the list of search results@@commandPalette.results.label:Results`;
export const RECENT_LABEL = $localize`:Heading of the recently chosen places and datasets in the search@@nav.search.recent:Recent`;
export const CLEAR_RECENT_LABEL = $localize`:Option that forgets the recently chosen places and datasets@@nav.search.clearRecent:Clear recent`;
export const TABS_LABEL = $localize`:Heading of the search results that are tabs of the page shown now@@commandPalette.group.tabs:On this page`;
export const PLACES_LABEL = $localize`:Heading of the places group in the search results@@search.globalSearch.places:Places`;
export const DATASETS_LABEL = $localize`:Heading of the datasets group in the search results@@search.globalSearch.datasets:Datasets`;
export const INDICATORS_LABEL = $localize`:Heading of the indicators group in the search results@@search.globalSearch.indicators:Indicators`;
export const CATEGORIES_LABEL = $localize`:Heading of the categories group in the search results@@commandPalette.group.categories:Categories`;
export const PAGES_LABEL = $localize`:Heading of the group of the app's pages in the search results@@commandPalette.group.pages:Pages`;
export const NO_RESULTS = $localize`:Said to screen readers when the search finds nothing@@search.globalSearch.noResults:No results`;

/** "1 result", "5 results" in the build's plural forms (Romanian one / few / other). */
export function resultCount(count: number): string {
  const n = formatNumber(count);
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:Number of search results said to screen readers, plural form "one"@@search.globalSearch.resultsOne:${n}:count: result`;
    case 'few':
      return $localize`:Number of search results, plural form "few" (Romanian 0, 2–19, 101–119…; unused in English)@@search.globalSearch.resultsFew:${n}:count: results`;
    default:
      return $localize`:Number of search results, plural form "other" (English 2+; Romanian 20+, which takes "de")@@search.globalSearch.resultsOther:${n}:count: results`;
  }
}

/** "1 dataset", "12 datasets": how many published datasets a category (and its sub-categories) holds. */
export function datasetCount(count: number): string {
  const n = formatNumber(count);
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:How many datasets a category holds, in a search result, plural form "one"@@commandPalette.category.datasetsOne:${n}:count: dataset`;
    case 'few':
      return $localize`:How many datasets a category holds, plural form "few" (Romanian 0, 2–19, 101–119…; unused in English)@@commandPalette.category.datasetsFew:${n}:count: datasets`;
    default:
      return $localize`:How many datasets a category holds, plural form "other" (English 2+; Romanian 20+, which takes "de")@@commandPalette.category.datasetsOther:${n}:count: datasets`;
  }
}

/** Texts the preview shows in more than one place. */
export const PREVIEW_TEXTS = {
  explore: $localize`:Link in the search preview (and under the results on small screens) to the active indicator in Explore@@commandPalette.preview.explore:Open in Explore`,
  levels: $localize`:Label of the levels a dataset is published at, in the search preview@@commandPalette.preview.levels:Levels`,
  periods: $localize`:Label of a dataset's first and last period, in the search preview@@commandPalette.preview.periods:Periods`,
};
