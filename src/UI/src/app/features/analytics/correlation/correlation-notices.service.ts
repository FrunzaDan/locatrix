import { inject, Injectable } from '@angular/core';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { parseIndicatorKey } from '../../../interfaces/catalog';
import { lowerFirst } from '../../../core/i18n/text';
import { formatPeriod } from '../../../core/i18n/format';
import { Choice, choiceNotice, CorrelationView, ON } from '../analytics-url-state';
import { lagLabel, logBlockedText } from './correlation-texts';
import { AXIS_NAMES, AxisKey } from './correlation-model';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';

/**
 * Why parts of the correlation panel's link were not used (an indicator, level, period, % change start, computed axis,
 * log scale, lag or dot size it cannot show), in sentences for the page's notice. Provided by `lx-correlation-panel`.
 */
@Injectable()
export class CorrelationNotices {
  private readonly catalog = inject(CatalogStore);
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);

  /**
   * Why parts of the URL were not used. A parameter that equals what the panel last emitted (`last`) is the echo of
   * the user's own choice (e.g. a period the newly chosen indicator lacks) and is not reported.
   */
  list(last: CorrelationView | null): string[] {
    const s = this.selection;
    const notices: string[] = [];
    const axis = (
      name: string,
      key: Choice<string>,
      lastKey: string | null | undefined,
      period: Choice<string> | null,
      lastPeriod: string | null | undefined,
      from: Choice<string>,
      lastFrom: string | null | undefined,
      end: string | undefined,
      option: IndicatorOption | undefined,
    ) => {
      if (key.rejected && key.rejected !== lastKey) {
        notices.push(
          choiceNotice(
            $localize`:Noun in the notice that a link's indicator is not available; axis is X, Y or Z@@data.correlationPanel.indicatorForAxis:indicator for the ${name}:axis: axis`,
            key.rejected,
            this.label(key.value),
          ),
        );
      }
      if (period?.rejected && period.rejected !== lastPeriod) {
        notices.push(this.periodNotice(option?.indicator.name, period.rejected, period.value));
      }
      if (from.rejected && from.rejected !== lastFrom) {
        notices.push(this.fromNotice(option?.indicator.name, from.rejected, end, from.value));
      }
    };
    const level = s.levelChoice();
    if (level.rejected && level.rejected !== last?.level) {
      const known = s.comparableLevels().find((l) => l === level.rejected);
      const shown = level.value ? s.levelName(level.value) : null;
      notices.push(
        known
          ? s.notSharedText(lowerFirst(s.levelName(known)), shown && lowerFirst(shown))
          : choiceNotice(
              $localize`:Noun in the notice that a link's level of places is not available@@data.correlationPanel.levelNoun:level of places`,
              level.rejected,
              shown && lowerFirst(shown),
            ),
      );
    }
    axis(
      'X',
      s.xChoice(),
      last?.x,
      s.xPeriodChoice(),
      last?.xPeriod,
      s.xFromChoice(),
      last?.xFrom,
      s.xPeriod(),
      s.xOption(),
    );
    axis(
      'Y',
      s.yChoice(),
      last?.y,
      // With a lag Y's period follows X's: the link's own `yperiod` is not used.
      s.lagOn() ? null : s.yPeriodChoice(),
      last?.yPeriod,
      s.yFromChoice(),
      last?.yFrom,
      s.yPeriod(),
      s.yOption(),
    );
    if (s.is3d()) {
      axis(
        'Z',
        s.zChoice(),
        last?.z,
        s.zPeriodChoice(),
        last?.zPeriod,
        s.zFromChoice(),
        last?.zFrom,
        s.zPeriod(),
        s.zOption(),
      );
    }
    for (const key of s.is3d() ? (['x', 'y', 'z'] as const) : (['x', 'y'] as const)) {
      this.combineNotices(key, last, notices);
    }
    this.optionNotices(last, notices);
    return notices;
  }

  /**
   * Why an axis's computed value (ADR-0092) in the link was not used: an unknown operation, a second indicator not
   * offered, a period of it without values, a difference of two units, or a pair the rule forbids (ADR-0048).
   */
  private combineNotices(key: AxisKey, last: CorrelationView | null, notices: string[]): void {
    const c = this.selection.axisCombine(key);
    const axis = AXIS_NAMES[key];
    const lastOp = last?.[`${key}Op`];
    const lastWith = last?.[`${key}With`];
    const lastPeriod = last?.[`${key}WithPeriod`];
    const op = c.opChoice();
    if (op.rejected && op.rejected !== lastOp) {
      const rejected = op.rejected;
      notices.push(
        $localize`:Notice; the link's operation of a computed axis is unknown; axis is X, Y or Z@@axisMaths.notice.op:“${rejected}:rejected:” is not an operation the ${axis}:axis: axis can compute (minus, over or share); it shows its own indicator.`,
      );
    }
    const withChoice = c.withChoice();
    if (withChoice.rejected && withChoice.rejected !== lastWith) {
      notices.push(
        choiceNotice(
          $localize`:Noun in the notice that a link's second indicator of a computed axis is not available; axis is X, Y or Z@@axisMaths.notice.withNoun:second indicator for the ${axis}:axis: axis`,
          withChoice.rejected,
          this.label(withChoice.value),
        ),
      );
    }
    const period = c.periodChoice();
    if (period.rejected && period.rejected !== lastPeriod) {
      notices.push(
        this.periodNotice(c.withOption()?.indicator.name, period.rejected, period.value),
      );
    }
    const asked = this.selection.params[`${key}op`]();
    if (asked && asked !== lastOp && c.unitClash()) {
      const a = this.selection.axisBase(key)?.indicator.name ?? THE_INDICATOR;
      const b = c.withOption()?.indicator.name ?? THE_INDICATOR;
      notices.push(
        $localize`:Notice; a link's difference of two indicators in different units is not computed; axis is X, Y or Z@@axisMaths.notice.units:${a}:a: and ${b}:b: are in different units, so the ${axis}:axis: axis cannot show their difference; it shows ${a}:a:.`,
      );
    }
    if (asked && asked !== lastOp && c.clash()) {
      notices.push(
        $localize`:Notice; a link's computed axis would pair crime and justice data with election or census identity data, which is never shown; axis is X, Y or Z@@axisMaths.notice.clash:The ${axis}:axis: axis's second indicator cannot be shown with another axis's (justice data are never set against civic or identity data); it shows its own indicator.`,
      );
    }
  }

  /** Notices for the log scales, the lag and the dot size of a link that could not be used. */
  private optionNotices(last: CorrelationView | null, notices: string[]): void {
    const logs: [AxisKey, Choice<boolean>, boolean | undefined][] = [
      ['x', this.data.logXChoice(), last?.logX],
      ['y', this.data.logYChoice(), last?.logY],
      ['z', this.data.logZChoice(), last?.logZ],
    ];
    for (const [key, choice, lastOn] of logs) {
      if (!choice.rejected || (choice.rejected === ON && lastOn)) {
        continue;
      }
      const count = this.data.nonPositive()[key];
      notices.push(
        choice.rejected === ON && count > 0
          ? `${logBlockedText(AXIS_NAMES[key], count)} ${LINEAR_SHOWN}`
          : choiceNotice(
              $localize`:Noun in the notice that a link's log scale setting is not available; axis is X, Y or Z@@data.correlationPanel.logNoun:log scale setting for the ${AXIS_NAMES[key]}:axis: axis`,
              choice.rejected,
              LINEAR_AXIS,
            ),
      );
    }
    const lag = this.selection.lagChoice();
    if (lag.rejected && lag.rejected !== (last?.lag ?? null)?.toString()) {
      const reason = this.selection.lagReason();
      notices.push(
        reason
          ? $localize`:Notice; the lag of the link cannot be used; reason is a sentence@@data.correlationPanel.lagUnused:The link's lag (“${lag.rejected}:lag:”) is not used. ${reason}:reason:`
          : choiceNotice(
              $localize`:Noun in the notice that a link's lag is not available@@data.correlationPanel.lagNoun:lag between the periods of X and Y`,
              lag.rejected,
              lag.value === null ? null : lagLabel(lag.value),
            ),
      );
    }
    const size = this.data.sizeChoice();
    if (size.rejected && !(size.rejected === ON && last?.size)) {
      notices.push(
        size.rejected === ON && this.data.sizeReason()
          ? $localize`:Notice; the link asks for dots sized by population, which is not possible; reason is a sentence@@data.correlationPanel.sizeUnused:Dots cannot be sized by population. ${this.data.sizeReason()}:reason:`
          : choiceNotice(
              $localize`:Noun in the notice that a link's dot size setting is not available@@data.correlationPanel.sizeNoun:dot size setting`,
              size.rejected,
              null,
            ),
      );
    }
  }

  /** "GDP has no region values for “1999”; showing 2023 instead." */
  private periodNotice(
    indicator: string | undefined,
    rejected: string,
    shown: string | null,
  ): string {
    const name = indicator ?? THE_INDICATOR;
    const level = this.selection.levelNoun();
    if (shown) {
      const period = formatPeriod(shown);
      return $localize`:Notice; the period of the link has no values, another is shown. level such as county@@data.correlationPanel.periodShowing:${name}:indicator: has no ${level}:level: values for “${rejected}:rejected:”; showing ${period}:shown: instead.`;
    }
    return $localize`:Notice; the period of the link has no values. level such as county@@data.correlationPanel.periodMissing:${name}:indicator: has no ${level}:level: values for “${rejected}:rejected:”.`;
  }

  /** "The % change of GDP needs a start before 2023 with region values; “2024” is not one, showing 2010 instead." */
  private fromNotice(
    indicator: string | undefined,
    rejected: string,
    end: string | undefined,
    shown: string | null,
  ): string {
    const name = indicator ?? THE_INDICATOR;
    const level = this.selection.levelNoun();
    const to = formatPeriod(end);
    if (shown) {
      const from = formatPeriod(shown);
      return $localize`:Notice; the start period of a % change in the link is not usable, another is shown. level such as county@@data.correlationPanel.fromShowing:The % change of ${name}:indicator: needs a start period before ${to}:to: with ${level}:level: values; “${rejected}:rejected:” is not one, showing the change from ${from}:shown: instead.`;
    }
    return $localize`:Notice; the start period of a % change in the link is not usable, the value is shown. level such as county@@data.correlationPanel.fromMissing:The % change of ${name}:indicator: needs a start period before ${to}:to: with ${level}:level: values; “${rejected}:rejected:” is not one, showing the value of ${to}:to: instead.`;
  }

  /** "Name (Dataset)" of an indicator key, for a notice; null when the catalog lacks it. */
  private label(key: string | null): string | null {
    const o = this.catalog.indicatorOption(parseIndicatorKey(key ?? ''));
    return o ? `${o.indicator.name} (${o.dataset.title})` : null;
  }
}

const THE_INDICATOR = $localize`:Stands for the indicator's name when it is unknown, at the start of a sentence@@data.correlationPanel.theIndicator:The indicator`;
const LINEAR_AXIS = $localize`:What is shown instead of a log scale, inside a sentence@@data.correlationPanel.linearAxis:a linear axis`;
const LINEAR_SHOWN = $localize`:After the reason a log scale cannot be used, in a link notice@@data.correlationPanel.linearShown:Showing a linear axis instead.`;
