import { computed, inject, Injectable } from '@angular/core';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { catchUp } from '../../../shared/analytics/inequality';
import {
  differenceDecimals,
  differenceUnit,
} from '../../../shared/analytics/value-view-difference';
import {
  AxisSpec,
  ScatterPoint,
} from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { PlaceNames } from '../../../shared/geography/place-names';
import { traitNotes } from '../../../shared/indicators/indicator-traits';
import { catchCsv, catchNotes } from './gaps-report';
import { GapsSelection } from './gaps-selection.service';
import {
  catchQuestion,
  CHANGE_LABELS,
  changeAxis,
  CONTROL_FAILED,
  controlNote,
  NO_CONTROL,
  PCT_MODELLED,
  PCT_SUMS,
} from './gaps-texts';

/**
 * "Did the places behind catch up?" of the Gaps tab: each place's start value against its change to the latest period
 * (difference or % change, as the value views offer them), Spearman's ρ, n and ρ with the links' size control held
 * fixed, the notes and the CSV. Numbers only, never a verdict (ask and point, ADR-0048 amendment).
 */
@Injectable()
export class GapsCatchUp {
  private readonly catalog = inject(CatalogStore);
  private readonly selection = inject(GapsSelection);
  private readonly placeNames = inject(PlaceNames);

  readonly changeOptions = computed(() =>
    this.selection.changeOptions().map((c) => ({ value: c, label: CHANGE_LABELS[c] })),
  );
  /** Why only one kind of change is offered; null when both are. */
  readonly changeHint = computed(() => {
    const options = this.selection.changeOptions();
    if (options.length !== 1) {
      return null;
    }
    return options[0] === 'diff' ? PCT_MODELLED : PCT_SUMS;
  });
  /** Why no change is given: the method changed between the start and the latest period (ADR-0106). */
  readonly broken = computed(() => {
    const why = this.selection.changeBroken();
    return this.selection.catchActive() && why
      ? { ...why, label: why.start === null ? null : formatPeriod(why.start) }
      : null;
  });
  /** The start's or the latest period's values are on their way. */
  readonly loading = computed(
    () =>
      this.selection.catchActive() &&
      !this.broken() &&
      [this.selection.from(), this.selection.end()].some((p) => this.selection.valuesLoading(p)),
  );
  /** The size control is read in three steps, after the values. */
  private readonly controlLoading = computed(
    () =>
      this.selection.links.isLoading() ||
      this.selection.controlOutline.isLoading() ||
      this.selection.controlIndex.isLoading(),
  );
  readonly result = computed(() => {
    const from = this.selection.from();
    const end = this.selection.end();
    const change = this.selection.change();
    if (
      !this.selection.catchActive() ||
      !from ||
      !end ||
      !change ||
      this.broken() ||
      this.loading()
    ) {
      return null;
    }
    const values = this.selection.valuesAt();
    return catchUp(
      values.get(from) ?? new Map(),
      values.get(end) ?? new Map(),
      change,
      this.selection.controlValues(),
    );
  });
  readonly questionText = computed(() => {
    const name = this.selection.option()?.indicator.name ?? '';
    return catchQuestion(
      lowerFirst(name),
      formatPeriod(this.selection.from()),
      formatPeriod(this.selection.end()),
    );
  });
  readonly changeAxis = computed<AxisSpec>(() => {
    const indicator = this.selection.option()?.indicator;
    const pct = this.selection.change() === 'pct';
    return {
      label: changeAxis(this.selection.from() ?? '', this.selection.end() ?? ''),
      unit: pct ? '%' : differenceUnit(indicator?.unit ?? ''),
      decimals: pct ? 1 : differenceDecimals(indicator?.unit ?? '', indicator?.decimals ?? 0),
    };
  });
  /** The names in the CSV, whose rows have the place's id. */
  private readonly names = computed(
    () => new Map(this.selection.places().map((p) => [p.id, p.name])),
  );
  readonly scatter = computed(() => {
    const result = this.result();
    const option = this.selection.option();
    if (!result || !option) {
      return null;
    }
    const points: ScatterPoint[] = result.points.map((p) => ({
      id: p.id,
      name: this.placeNames.name(p.id),
      x: p.start,
      y: p.change,
    }));
    return {
      points,
      x: {
        label: `${option.indicator.name} (${formatPeriod(this.selection.from())})`,
        unit: option.indicator.unit,
        decimals: option.indicator.decimals,
      },
      y: this.changeAxis(),
    };
  });
  readonly chips = computed(() => {
    const result = this.result();
    if (!result) {
      return null;
    }
    return {
      rho: formatNumber(result.rho, 2),
      n: formatNumber(result.points.length),
      partial: result.partial
        ? formatNumber(result.partial.rho, 2)
        : this.controlLoading()
          ? '…'
          : this.selection.links.error() ||
              this.selection.controlOutline.error() ||
              this.selection.controlIndex.error()
            ? CONTROL_FAILED
            : NO_CONTROL,
      partialN: result.partial ? formatNumber(result.partial.n) : null,
      control: this.selection.controlOption()?.indicator.name ?? null,
    };
  });
  readonly notes = computed(() => {
    const result = this.result();
    if (!result) {
      return [];
    }
    const control = this.selection.controlOption();
    const period = this.selection.controlPeriod();
    return [
      ...catchNotes(result, (n) => this.catalog.levelCount(this.selection.level(), n)),
      ...(control && period && result.partial
        ? [
            controlNote(
              `${control.indicator.name} (${control.dataset.title})`,
              period,
              this.selection.from() ?? '',
            ),
          ]
        : []),
      ...traitNotes(control?.indicator),
    ];
  });

  /** The scatter's CSV (one row per place, the chips as summary lines), or null while it is closed. */
  csv() {
    const option = this.selection.option();
    const result = this.result();
    const from = this.selection.from();
    const to = this.selection.end();
    if (!option || !result || !from || !to) {
      return null;
    }
    const control = this.selection.controlOption();
    const controlPeriod = this.selection.controlPeriod();
    const controlValues = this.selection.controlValues();
    const kind = this.selection.change() === 'pct' ? 'percent' : 'difference';
    return {
      from,
      to,
      ...catchCsv({
        result,
        names: this.names(),
        levelNoun: this.selection.levelNoun(),
        from,
        to,
        unit: option.indicator.unit,
        changeHeader: `change ${from}-${to} (${kind}, computed) [${this.changeAxis().unit}]`,
        control:
          control && controlPeriod && controlValues
            ? {
                name: control.indicator.name,
                period: controlPeriod,
                unit: control.indicator.unit,
                values: controlValues,
              }
            : null,
      }),
    };
  }
}
