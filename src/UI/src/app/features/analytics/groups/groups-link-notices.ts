import { parseIndicatorKey } from '../../../interfaces/catalog';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { choiceNotice, ON } from '../analytics-url-state';
import { formatPeriod } from '../../../core/i18n/format';
import { GroupsUrlState } from '../groups-url-state';
import { lowerFirst } from '../../../core/i18n/text';
import { MATCH_NOUN, matchNotice } from './groups-match-texts';
import { CAPITA, GroupsSelection } from './groups-selection.service';
import {
  AS_PUBLISHED,
  capitaNotice,
  GROUPING_NOUN,
  GROUPING_PERIOD_NOUN,
  INDICATOR_NOUN,
  LEVEL_NOUN,
  periodNotice,
  VALUES_NOUN,
  WITHIN_NOUN,
  withinNotice,
} from './groups-texts';

/**
 * Why parts of the link were not used, in words. A value that echoes the panel's own last choice (`last`) is not
 * reported.
 */
export function groupsLinkNotices(
  selection: GroupsSelection,
  catalog: CatalogStore,
  last: GroupsUrlState | null,
): string[] {
  const notices: string[] = [];
  const label = (key: string | null) => {
    const o = catalog.indicatorOption(parseIndicatorKey(key ?? ''));
    return o ? `${o.indicator.name} (${o.dataset.title})` : null;
  };
  const ind = selection.indicatorChoice();
  if (ind.rejected && ind.rejected !== last?.indicator) {
    notices.push(choiceNotice(INDICATOR_NOUN, ind.rejected, label(ind.value)));
  }
  const level = selection.levelChoice();
  if (level.rejected && level.rejected !== last?.level) {
    notices.push(
      choiceNotice(
        LEVEL_NOUN,
        level.rejected,
        level.value ? lowerFirst(catalog.levelName(level.value)) : null,
      ),
    );
  }
  const period = selection.periodChoice();
  if (period.rejected && period.rejected !== last?.period) {
    notices.push(
      periodNotice(
        selection.indicator()?.name ?? INDICATOR_NOUN,
        selection.levelNoun(),
        period.rejected,
        period.value,
      ),
    );
  }
  const by = selection.byChoice();
  if (by.rejected && by.rejected !== last?.by) {
    const shown = selection.groupingChoices().find((c) => c.value === by.value)?.label ?? null;
    notices.push(choiceNotice(GROUPING_NOUN, by.rejected, shown && lowerFirst(shown)));
  }
  const byPeriod = selection.byPeriodChoice();
  if (byPeriod.rejected && byPeriod.rejected !== last?.byPeriod) {
    notices.push(
      choiceNotice(
        GROUPING_PERIOD_NOUN,
        byPeriod.rejected,
        byPeriod.value ? formatPeriod(byPeriod.value) : null,
      ),
    );
  }
  const values = selection.valuesChoice();
  if (values.rejected && !(values.rejected === CAPITA && last?.values === CAPITA)) {
    notices.push(
      values.rejected === CAPITA
        ? capitaNotice(selection.capitaReason() ?? '')
        : choiceNotice(VALUES_NOUN, values.rejected, lowerFirst(AS_PUBLISHED)),
    );
  }
  const within = selection.withinChoice();
  if (within.rejected && !(within.rejected === ON && last?.within)) {
    notices.push(
      within.rejected === ON && selection.withinReason()
        ? withinNotice(selection.withinReason()!)
        : choiceNotice(WITHIN_NOUN, within.rejected, null),
    );
  }
  const match = selection.matchChoice();
  if (match.rejected && !(match.rejected === ON && last?.match)) {
    notices.push(
      match.rejected === ON && selection.matchReason()
        ? matchNotice(selection.matchReason()!)
        : choiceNotice(MATCH_NOUN, match.rejected, null),
    );
  }
  return notices;
}
