import { computed, linkedSignal, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { parseIndicatorKey } from '../../../interfaces/catalog';
import { DatasetOutline } from '../../../shared/analytics/dataset-outline';
import { valueOf } from '../../../core/stores/resource-value';
import { Choice, resolveChoice } from '../analytics-url-state';
import { AxisOp, mayMinus, nearestPeriod, parseAxisOp } from './axis-combine';

/** A computed axis in force (ADR-0092): A and B as published, each at its period. */
export interface ActiveCombine {
  readonly op: AxisOp;
  readonly a: IndicatorOption;
  readonly b: IndicatorOption;
  readonly aPeriod: string;
  readonly bPeriod: string;
  /** B's period set against the start of A's % change (the same, else the nearest); null without a % change. */
  readonly bFrom: string | null;
}

/** What one axis's combine control reads from the panel. */
export interface CombineInputs {
  readonly catalog: CatalogStore;
  readonly outline: (datasetId: string) => Observable<DatasetOutline>;
  /** The link's `…op`, `…with` and `…withperiod`. */
  readonly op: () => string | undefined;
  readonly with: () => string | undefined;
  readonly withPeriod: () => string | undefined;
  /** The axis's own indicator (A), its period and the start of its % change. */
  readonly a: Signal<IndicatorOption | undefined>;
  readonly aPeriod: Signal<string | undefined>;
  readonly aFrom: Signal<string | undefined>;
  /** The indicators B may be: published at a level of the axes, never a forbidden pair with any axis (ADR-0048). */
  readonly keys: Signal<readonly string[]>;
  /** B's default when the link names none (the population, the total A is part of, …). */
  readonly fallback: (op: AxisOp) => string | null;
  /** B's periods at the chosen level, latest first. */
  readonly periods: (
    outline: DatasetOutline | undefined,
    option: IndicatorOption | undefined,
  ) => string[];
  /** Whether the axis is shown at all (Z only in 3D). */
  readonly on: Signal<boolean>;
  /** B and another axis's B are a pair the rule forbids (ADR-0048): B is not used. */
  readonly clash: Signal<boolean>;
}

/**
 * One axis's "Combine with another indicator…" (ADR-0092): the operation, the second indicator B and its period, each
 * from the link when it is offered, else a default, with what was rejected (for the panel's notices). Created in
 * `CorrelationSelection`'s injection context (it holds a resource).
 */
export class AxisCombineState {
  constructor(private readonly inputs: CombineInputs) {}

  /** The link's operation; an unknown one is rejected (the axis shows A as published). */
  readonly opChoice = computed<Choice<AxisOp>>(() => {
    const raw = this.inputs.op();
    if (!this.inputs.on() || !raw) {
      return { value: null, rejected: null };
    }
    const op = parseAxisOp(raw);
    return op ? { value: op, rejected: null } : { value: null, rejected: raw };
  });
  readonly op = linkedSignal<AxisOp | null>(() => this.opChoice().value);

  /** The link's B when it is offered, else the default for the operation; none without an operation. */
  readonly withChoice = computed<Choice<string>>(() => {
    const op = this.op();
    if (!op) {
      return { value: null, rejected: null };
    }
    return resolveChoice(this.inputs.with(), this.inputs.keys(), this.inputs.fallback(op));
  });
  readonly withKey = linkedSignal<string | null>(() => this.withChoice().value);
  /** B, while an operation is chosen. */
  readonly withOption = computed(() =>
    this.op()
      ? this.inputs.catalog.indicatorOption(parseIndicatorKey(this.withKey() ?? ''))
      : undefined,
  );

  readonly outline = rxResource({
    params: () => this.withOption()?.dataset.id,
    stream: ({ params }) => this.inputs.outline(params),
  });
  /** B's periods at the level, latest first. */
  readonly periodList = computed(() =>
    this.inputs.periods(valueOf(this.outline), this.withOption()),
  );
  /** B's period when the link names none: A's period if B has it, else the nearest. */
  readonly defaultPeriod = computed(() => nearestPeriod(this.periodList(), this.inputs.aPeriod()));
  readonly periodChoice = computed<Choice<string>>(() => {
    if (!this.withOption()) {
      return { value: null, rejected: null };
    }
    const requested = this.inputs.withPeriod();
    // Without B's periods nothing can be checked: keep the request so the link survives a failed load.
    return this.outline.error()
      ? { value: requested ?? null, rejected: null }
      : resolveChoice(requested, this.periodList(), this.defaultPeriod());
  });
  readonly period = linkedSignal<string | undefined>(() => this.periodChoice().value ?? undefined);

  /** B pairs with another axis's B in a way the rule forbids (ADR-0048): not computed, said in a notice. */
  readonly clash = computed(() => !!this.withOption() && this.inputs.clash());

  /** `minus` with B in another unit than A: not computed (A alone is shown), said in a notice. */
  readonly unitClash = computed(() => {
    const a = this.inputs.a();
    const b = this.withOption();
    return this.op() === 'minus' && !!a && !!b && !mayMinus(a.indicator, b.indicator);
  });

  /** The computed axis in force; null: the axis shows A as published (or its % change). */
  readonly active = computed<ActiveCombine | null>(() => {
    const op = this.op();
    const a = this.inputs.a();
    const b = this.withOption();
    const aPeriod = this.inputs.aPeriod();
    const bPeriod = this.period();
    if (!op || !a || !b || !aPeriod || !bPeriod || this.unitClash() || this.inputs.clash()) {
      return null;
    }
    const from = this.inputs.aFrom();
    return {
      op,
      a,
      b,
      aPeriod,
      bPeriod,
      bFrom: from ? nearestPeriod(this.periodList(), from) : null,
    };
  });
}
