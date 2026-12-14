import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Signal,
  WritableSignal,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { formatPeriod } from '../../../core/i18n/format';
import { logBlockedText } from './correlation-texts';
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
  readonly log: boolean;
  /** Why a log scale is not possible, else null. */
  readonly logHint: string | null;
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
        log: this.data.logOn()[key],
        logHint: blocked[key] > 0 ? logBlockedText(AXIS_NAMES[key], blocked[key]) : null,
      };
    });
  });

  protected axisOption(key: AxisKey) {
    return this.selection.axisOption(key);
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

const AXIS_LEGENDS: Record<AxisKey, string> = {
  x: $localize`:Legend of the first indicator's controls@@data.correlationPanel.axisLegendX:X axis`,
  y: $localize`:Legend of the second indicator's controls@@data.correlationPanel.axisLegendY:Y axis`,
  z: $localize`:Legend of the third indicator's controls@@data.correlationPanel.axisLegendZ:Z axis (third indicator)`,
};
