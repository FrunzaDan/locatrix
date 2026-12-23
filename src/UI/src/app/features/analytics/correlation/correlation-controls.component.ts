import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Signal,
  WritableSignal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { logBlockedText } from './correlation-texts';
import {
  AXIS_OPS,
  AxisOp,
  combinedFormulaText,
  combineExclusionText,
  mayMinus,
} from './axis-combine';
import { AXIS_NAMES, AxisKey } from './correlation-model';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';

/** What the template needs to draw one axis's controls. */
interface AxisControls {
  readonly key: AxisKey;
  readonly legend: string;
  readonly indicator: string | null;
  readonly periods: readonly PeriodOption[];
  readonly period: string | undefined;
  /** Set when the period follows from the lag (Y only): the select is disabled and this says why. */
  readonly periodHint: string | null;
  readonly change: boolean;
  /** Why a % change is not possible (one period only), else null. */
  readonly changeHint: string | null;
  readonly fromPeriods: readonly PeriodOption[];
  readonly from: string | undefined;
  /** Changes left out because the series breaks between the two periods, and the start to take instead (ADR-0106). */
  readonly broken: { readonly text: string; readonly start: PeriodOption | null } | null;
  readonly log: boolean;
  /** Why a log scale is not possible, else null. */
  readonly logHint: string | null;
  /** "Combine with another indicator…" (ADR-0092). */
  readonly combine: CombineControls;
}

/** What the template needs to draw one axis's computed value (ADR-0092). */
interface CombineControls {
  /** The operation chosen; null: the published values. */
  readonly op: AxisOp | null;
  readonly ops: readonly {
    readonly value: AxisOp;
    readonly label: string;
    readonly disabled: boolean;
  }[];
  /** Why `minus` is off (B in another unit), else null. */
  readonly opHint: string | null;
  readonly with: string | null;
  readonly periods: readonly PeriodOption[];
  readonly period: string | undefined;
  /** "Computed in the browser from published values: …" while the axis is computed. */
  readonly formula: string | null;
  /** The places left out, and why; null when none. */
  readonly leftOut: string | null;
}

interface PeriodOption {
  readonly label: string;
  readonly value: string;
}

/**
 * The correlation panel's controls: each axis's indicator, period, value or % change between two periods, and log
 * scale; the 2D options (lag, dot size by population); the level of places. Reads and sets the panel's
 * {@link CorrelationSelection} and {@link CorrelationData}; the panel reports the result to the page's URL.
 */
@Component({
  selector: 'lx-correlation-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatSelectModule,
    IconComponent,
    IndicatorSelectComponent,
    SourceChipComponent,
  ],
  templateUrl: './correlation-controls.component.html',
  styleUrl: './correlation-controls.component.scss',
})
export class CorrelationControlsComponent {
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);

  protected readonly is3d = this.selection.is3d;
  protected readonly axisGroups = this.selection.axisGroups;
  protected readonly withGroups = this.selection.withGroups;
  protected readonly withLabel = $localize`:Label of the picker of the second indicator B of a computed axis@@axisMaths.control.withLabel:Second indicator (B)`;
  protected readonly lagOn = this.selection.lagOn;
  protected readonly lagK = this.selection.lagK;
  protected readonly lagReason = this.selection.lagReason;
  protected readonly lagOptions = this.selection.lagOptions;
  protected readonly levelOptions = this.selection.levelOptions;
  protected readonly chosenLevel = this.selection.chosenLevel;
  protected readonly levelHint = this.selection.levelHint;
  protected readonly sizeActive = this.data.sizeActive;
  protected readonly sizeReason = this.data.sizeReason;
  protected readonly sizeOn = this.data.sizeOn;

  private readonly axisState: Record<
    AxisKey,
    {
      key: WritableSignal<string | null>;
      period: WritableSignal<string | undefined>;
      from: WritableSignal<string | undefined>;
      log: WritableSignal<boolean>;
      periods: Signal<string[]>;
    }
  > = {
    x: {
      key: this.selection.xKey,
      period: this.selection.xPeriod,
      from: this.selection.xFrom,
      log: this.data.logX,
      periods: this.selection.xPeriodList,
    },
    y: {
      key: this.selection.yKey,
      period: this.selection.yPeriod,
      from: this.selection.yFrom,
      log: this.data.logY,
      periods: this.selection.yPeriodList,
    },
    z: {
      key: this.selection.zKey,
      period: this.selection.zPeriod,
      from: this.selection.zFrom,
      log: this.data.logZ,
      periods: this.selection.zPeriodList,
    },
  };

  /** Each axis's controls: indicator, value or % change between two periods, log scale. */
  protected readonly axisControls = computed<AxisControls[]>(() => {
    const s = this.selection;
    const keys: AxisKey[] = s.is3d() ? ['x', 'y', 'z'] : ['x', 'y'];
    const blocked = this.data.nonPositive();
    const level = s.levelNoun();
    return keys.map((key) => {
      const state = this.axisState[key];
      const periods = state.periods();
      const period = state.period();
      const change = key === 'x' ? s.xChange() : key === 'y' ? s.yChange() : s.zChange();
      return {
        key,
        legend: AXIS_LEGENDS[key],
        indicator: state.key(),
        periods: periods.map((p) => ({ label: formatPeriod(p), value: p })),
        period,
        periodHint:
          key === 'y' && s.lagOn()
            ? $localize`:Hint under Y's period while a lag sets it@@data.correlationPanel.periodByLag:Set by the lag.`
            : null,
        change: !!change,
        changeHint:
          periods.length < 2
            ? $localize`:Why the % change switch is off; level such as county@@data.correlationPanel.changeOnePeriod:Only one period by ${level}:level:, so there is no change to compute.`
            : null,
        fromPeriods: periods
          .filter((p) => !!period && p < period)
          .map((p) => ({ label: formatPeriod(p), value: p })),
        from: change?.from,
        broken: this.brokenChange(key, periods),
        log: this.data.logOn()[key],
        logHint: blocked[key] > 0 ? logBlockedText(AXIS_NAMES[key], blocked[key]) : null,
        combine: this.combineControls(key),
      };
    });
  });

  private brokenChange(key: AxisKey, periods: readonly string[]): AxisControls['broken'] {
    const why = this.valuesOf(key).change?.why;
    const start = why?.start;
    return why
      ? {
          text: why.text,
          start:
            start && periods.includes(start) ? { label: formatPeriod(start), value: start } : null,
        }
      : null;
  }

  private valuesOf(key: AxisKey) {
    return key === 'x'
      ? this.data.xValues()
      : key === 'y'
        ? this.data.yValues()
        : this.data.zValues();
  }

  /** One axis's computed value: operation, B, B's period, the formula and the places left out (ADR-0092). */
  private combineControls(key: AxisKey): CombineControls {
    const c = this.selection.axisCombine(key);
    const a = this.selection.axisBase(key);
    const b = c.withOption();
    const unitsDiffer = !!a && !!b && !mayMinus(a.indicator, b.indicator);
    const active = c.active();
    const combined = active ? this.valuesOf(key).combined : null;
    return {
      op: c.op(),
      ops: AXIS_OPS.map((op) => ({
        value: op,
        label: OP_LABELS[op],
        disabled: op === 'minus' && unitsDiffer,
      })),
      opHint: unitsDiffer ? MINUS_OFF : null,
      with: c.withKey(),
      periods: c.periodList().map((p) => ({ label: formatPeriod(p), value: p })),
      period: c.period(),
      formula: active
        ? combinedFormulaText(
            {
              op: active.op,
              a: active.a.indicator,
              b: active.b.indicator,
              aPeriod: active.aPeriod,
              bPeriod: active.bPeriod,
            },
            formatPeriod,
          )
        : null,
      leftOut: combined
        ? combineExclusionText(combined.missing, combined.zeroBase, (n) => formatNumber(n))
        : null,
    };
  }

  protected withSources(key: AxisKey) {
    return this.data.withSources(key);
  }

  protected withOption(key: AxisKey) {
    return this.selection.axisCombine(key).active()?.b;
  }

  /** Sets an axis's operation; null shows the published values again. A computed axis and a lag never go together. */
  protected setOp(axis: AxisKey, op: AxisOp | null): void {
    const c = this.selection.axisCombine(axis);
    if (op) {
      this.selection.lagK.set(null);
    }
    c.op.set(op);
  }

  protected setWith(axis: AxisKey, key: string): void {
    this.selection.axisCombine(axis).withKey.set(key);
  }

  protected setWithPeriod(axis: AxisKey, period: string): void {
    this.selection.axisCombine(axis).period.set(period);
  }

  /** The axis's own indicator as published (its source chip). */
  protected axisOption(key: AxisKey) {
    return this.selection.axisBase(key);
  }

  protected axisSources(key: AxisKey) {
    return this.data.axisSources(key);
  }

  protected setIndicator(axis: AxisKey, key: string | null): void {
    this.axisState[axis].key.set(key);
  }

  /** Sets an axis's period (the end of its % change); a start no longer before it moves to the earliest one that is. */
  protected setPeriod(axis: AxisKey, period: string): void {
    const state = this.axisState[axis];
    state.period.set(period);
    const from = state.from();
    if (from && from >= period) {
      state.from.set(
        state
          .periods()
          .filter((p) => p < period)
          .at(-1),
      );
    }
  }

  /** Switches an axis between the value of one period and the % change from an earlier one (the earliest by default). */
  protected setChange(axis: AxisKey, on: boolean): void {
    const state = this.axisState[axis];
    if (!on) {
      state.from.set(undefined);
      return;
    }
    this.selection.lagK.set(null);
    const periods = state.periods();
    const earliest = periods.at(-1);
    const period = state.period();
    if (!earliest || periods.length < 2) {
      return;
    }
    if (!period || period <= earliest) {
      state.period.set(periods[0]);
    }
    state.from.set(earliest);
  }

  protected setFrom(axis: AxisKey, from: string): void {
    this.axisState[axis].from.set(from);
  }

  protected setLog(axis: AxisKey, on: boolean): void {
    this.axisState[axis].log.set(on);
  }

  protected setLag(k: number | null): void {
    this.selection.lagK.set(k);
  }
}

const OP_LABELS: Record<AxisOp, string> = {
  minus: $localize`:Option of a computed axis; the axis shows A minus B@@axisMaths.control.opMinus:Difference: A − B`,
  over: $localize`:Option of a computed axis; the axis shows A divided by B@@axisMaths.control.opOver:Ratio: A ÷ B`,
  share: $localize`:Option of a computed axis; the axis shows A as a percentage of B@@axisMaths.control.opShare:Share: A as % of B`,
};
const MINUS_OFF = $localize`:Why the difference option of a computed axis is off@@axisMaths.control.minusOff:A difference needs both indicators in one unit.`;

const AXIS_LEGENDS: Record<AxisKey, string> = {
  x: $localize`:Legend of the first indicator's controls@@data.correlationPanel.axisLegendX:X axis`,
  y: $localize`:Legend of the second indicator's controls@@data.correlationPanel.axisLegendY:Y axis`,
  z: $localize`:Legend of the third indicator's controls@@data.correlationPanel.axisLegendZ:Z axis (third indicator)`,
};
