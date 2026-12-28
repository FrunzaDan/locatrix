import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { formatNumber, formatPeriod, formatValue, unitLabel } from '../../../core/i18n/format';
import { IndicatorOption, SourceInfo } from '../../../interfaces/catalog';
import { IndicatorGroup } from '../../../shared/indicators/indicator-groups';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { conditionTest, tenthCutoff } from '../find-conditions';
import { IndicatorLoad } from '../find-catalog.service';
import {
  FindCondition,
  FindOp,
  needsValue,
  parseNumber,
  usesCountry,
  usesParent,
} from '../find-query';

/** A test the condition's menu offers, with its words. */
export interface OpChoice {
  readonly op: FindOp;
  readonly label: string;
}

/**
 * One condition of a search (UX wave 7, ADR-0080): the indicator (the picker Explore uses, by category and searchable),
 * the test, the number for "above" and "below", and under them the latest period, what the value is tested against
 * (the country's published value, each place's parent's, a tenth's cut-off) and the sources. A change is emitted
 * whole; the page writes it to the address.
 */
@Component({
  selector: 'lx-find-condition',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    IconComponent,
    IndicatorSelectComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    SourceChipComponent,
  ],
  templateUrl: './find-condition.component.html',
  styleUrl: './find-condition.component.scss',
})
export class FindConditionComponent {
  readonly condition = input.required<FindCondition>();
  /** Its place in the list, from 0 (named in the remove button's label). */
  readonly index = input.required<number>();
  readonly option = input.required<IndicatorOption | undefined>();
  readonly groups = input.required<readonly IndicatorGroup[]>();
  readonly ops = input.required<readonly OpChoice[]>();
  readonly load = input.required<IndicatorLoad | undefined>();
  readonly sources = input.required<readonly SourceInfo[]>();
  /** The country's name and the parents' level in lower case, for the line under the fields. */
  readonly country = input('');
  readonly parentLevel = input('');
  readonly changed = output<FindCondition>();
  readonly removed = output<void>();

  protected readonly key = computed(
    () => `${this.condition().datasetId}/${this.condition().indicatorId}`,
  );
  protected readonly needsValue = computed(() => needsValue(this.condition().op));
  protected readonly unit = computed(() => unitLabel(this.option()?.indicator.unit ?? ''));
  protected readonly removeLabel = computed(() => {
    const n = this.index() + 1;
    return $localize`:Label of the button that removes a condition of a search; n is its number in the list@@placeFinder.condition.remove:Remove condition ${n}:n:`;
  });
  protected readonly numberLabel = $localize`:Label of the number field of a condition (above or below this number)@@placeFinder.condition.number:Number`;
  protected readonly indicatorLabel = $localize`:Label of the indicator picker of a condition@@placeFinder.condition.indicator:Indicator`;
  protected readonly testLabel = $localize`:Label of the test menu of a condition (above, below, among the highest 10% of values…)@@placeFinder.condition.test:Test`;

  private format(value: number): string {
    const indicator = this.option()?.indicator;
    return formatValue(value, indicator?.unit ?? '', indicator?.decimals ?? 0);
  }

  /** Under the fields: the latest period and what a place's value is tested against, in words. */
  protected readonly facts = computed(() => {
    const load = this.load();
    if (!load || load.status === 'loading') {
      return {
        kind: 'loading' as const,
        text: $localize`:Under a condition while its values load@@placeFinder.condition.loading:Loading the latest values…`,
      };
    }
    if (load.status === 'error') {
      return {
        kind: 'error' as const,
        text: $localize`:Under a condition whose values could not be loaded@@placeFinder.condition.error:The values could not be loaded; no place can meet this condition.`,
      };
    }
    if (load.status === 'empty') {
      return {
        kind: 'error' as const,
        text: $localize`:Under a condition whose indicator has no value at the level@@placeFinder.condition.empty:No published value at this level; no place can meet this condition.`,
      };
    }
    const { data } = load;
    const period = formatPeriod(data.period);
    const latest = $localize`:Under a condition, the period of the values tested@@placeFinder.condition.latest:Latest period: ${period}:period:`;
    const parts = [latest];
    const op = this.condition().op;
    const test = conditionTest(this.condition(), data);
    if (usesCountry(op)) {
      const country = this.country();
      const value = test.kind === 'fixed' ? test.threshold : undefined;
      if (value === undefined) {
        return {
          kind: 'error' as const,
          text: $localize`:Under a condition comparing with the country's value when the source publishes none; country is its name, period the period@@placeFinder.condition.noCountry:The value of ${country}:country: is not published for ${period}:period:; no place can meet this condition.`,
        };
      }
      const shown = this.format(value);
      parts.push(
        $localize`:Under a condition, the country's published value it compares with; country is its name@@placeFinder.condition.countryValue:value of ${country}:country:: ${shown}:value:`,
      );
    } else if (usesParent(op)) {
      const level = this.parentLevel();
      if (!load.parents) {
        return {
          kind: 'error' as const,
          text: $localize`:Under a condition comparing each place with the place it lies in when the source publishes no value at that level; level e.g. county, period the period@@placeFinder.condition.noParent:No value by ${level}:level: is published for ${period}:period:; no place can meet this condition.`,
        };
      }
      parts.push(
        $localize`:Under a condition, how each place is compared with the place it lies in; level e.g. county@@placeFinder.condition.parentValue:each place against its ${level}:level:’s published value`,
      );
    } else if (op === 'top-tenth' || op === 'bottom-tenth') {
      const cut = tenthCutoff(data.values.values(), op === 'top-tenth' ? 'top' : 'bottom');
      const count = formatNumber(data.values.size);
      if (cut !== undefined) {
        const shown = this.format(cut);
        parts.push(
          op === 'top-tenth'
            ? $localize`:Under a condition, where the highest tenth of the places' values starts; count is how many places have a value@@placeFinder.condition.topCut:the highest 10% of ${count}:count: values start at ${shown}:value:`
            : $localize`:Under a condition, where the lowest tenth of the places' values ends; count is how many places have a value@@placeFinder.condition.bottomCut:the lowest 10% of ${count}:count: values end at ${shown}:value:`,
        );
      }
    }
    if (load.gaps > 0) {
      const gaps = formatNumber(load.gaps);
      parts.push(
        $localize`:Under a condition, how many places' values are coverage gaps (not measurements) and left out@@placeFinder.condition.gaps:${gaps}:count: coverage gaps left out`,
      );
    }
    return { kind: 'loaded' as const, text: parts.join(' · ') };
  });

  protected pickIndicator(key: string): void {
    const [datasetId, indicatorId] = key.split('/');
    if (datasetId && indicatorId) {
      this.changed.emit({ ...this.condition(), datasetId, indicatorId });
    }
  }

  protected pickOp(op: FindOp): void {
    const now = this.condition();
    if (!needsValue(op)) {
      this.changed.emit({ datasetId: now.datasetId, indicatorId: now.indicatorId, op });
      return;
    }
    this.changed.emit({ ...now, op, value: now.value ?? this.startValue() });
  }

  /** The number "above" or "below" starts at: the country's published value when there is one, else 0. */
  private startValue(): number {
    const load = this.load();
    const decimals = this.option()?.indicator.decimals ?? 0;
    const country = load?.status === 'loaded' ? load.data.countryValue : undefined;
    return country === undefined ? 0 : Number(country.toFixed(decimals));
  }

  /** A number typed; an emptied or unusable field shows again the number still tested. */
  protected setValue(field: HTMLInputElement): void {
    const value = parseNumber(field.value.trim().replace(',', '.'));
    if (value !== null) {
      this.changed.emit({ ...this.condition(), value });
    } else {
      field.value = String(this.condition().value ?? '');
    }
  }
}
