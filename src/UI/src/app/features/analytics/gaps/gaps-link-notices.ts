import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { formatPeriod } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { ChangeMode } from '../../../shared/analytics/inequality';
import { choiceNotice, ON } from '../analytics-url-state';
import { GapsUrlState } from '../gaps-url-state';
import { GapsSelection } from './gaps-selection.service';
import {
  CATCH_NOUN,
  CHANGE_LABELS,
  CHANGE_NOUN,
  FROM_NOUN,
  GapMeasure,
  INDICATOR_NOUN,
  LEVEL_NOUN,
  MEASURE_LABELS,
  MEASURE_NOUN,
  PERIOD_NOUN,
} from './gaps-texts';

/**
 * Why parts of the link were not used, in words. A value that echoes the panel's own last choice (`last`) is not
 * reported.
 */
export function gapsLinkNotices(
  s: GapsSelection,
  catalog: CatalogStore,
  last: GapsUrlState | null,
): string[] {
  const notices: string[] = [];
  const push = (
    choice: { readonly value: string | null; readonly rejected: string | null },
    echo: string | null | undefined,
    noun: string,
    shown: (value: string) => string | null,
  ) => {
    if (choice.rejected && choice.rejected !== echo) {
      notices.push(choiceNotice(noun, choice.rejected, choice.value ? shown(choice.value) : null));
    }
  };
  push(s.indicatorChoice(), last?.indicator, INDICATOR_NOUN, (v) => {
    const o = catalog.indicatorOption(parseIndicatorKey(v));
    return o ? `${o.indicator.name} (${o.dataset.title})` : null;
  });
  push(s.levelChoice(), last?.level, LEVEL_NOUN, (v) =>
    lowerFirst(catalog.levelName(v as GeoLevel)),
  );
  push(s.measureChoice(), last?.measure, MEASURE_NOUN, (v) =>
    lowerFirst(MEASURE_LABELS[v as GapMeasure]),
  );
  push(s.periodChoice(), last?.period, PERIOD_NOUN, formatPeriod);
  const catchChoice = s.catchChoice();
  if (catchChoice.rejected && !(catchChoice.rejected === ON && last?.catchUp)) {
    const reason = s.catchReason();
    notices.push(
      catchChoice.rejected === ON && reason
        ? reason
        : choiceNotice(CATCH_NOUN, catchChoice.rejected, null),
    );
  }
  push(s.fromChoice(), last?.from, FROM_NOUN, formatPeriod);
  push(s.changeChoice(), last?.change, CHANGE_NOUN, (v) =>
    lowerFirst(CHANGE_LABELS[v as ChangeMode]),
  );
  return notices;
}
