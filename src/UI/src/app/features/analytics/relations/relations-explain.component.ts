import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { IconName } from '../../../core/config/icons.constants';
import {
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
} from '../../../core/data/download-credits';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { IndicatorOption, SourceInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { downloadCsv } from '../../../shared/export/export';
import type { ImageFooter } from '../../../shared/export/image-credits';
import { ImageExportComponent } from '../../../shared/export/image-export/image-export.component';
import { indicatorIcon } from '../../../shared/indicators/topic-icons';
import { filterGroups, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import { traitNotes } from '../../../shared/indicators/indicator-traits';
import { AppLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { MAX_EXPLAIN } from '../relations-url-state';
import { explain, ExplainResult, explainVerdict } from './explain-model';
import {
  controlApplies,
  hasParents,
  PreparedControl,
  PreparedRelations,
  relationForbidden,
} from './relations-data';
import { controlName, explainVerdictLabel, pairLink, relationNotes } from './relations-texts';

interface TermView {
  readonly key: string;
  readonly order: number;
  readonly name: string;
  readonly period: string;
  readonly icon: IconName;
  readonly rho: string;
  readonly partial: string;
  readonly partialValue: number;
  readonly verdict: string;
  readonly step: string;
  readonly drop: string;
  readonly to2d: AppLink;
  readonly removeLabel: string;
}

/**
 * Explain… (ADR-0090): an outcome Y against up to six indicators at once, on percentile ranks over the places with every
 * value (`explain-model.ts`): each X's partial ρ with Y holding all the others (and the controls when asked), drawn as a
 * bar, the R² as the X's are added in the order chosen and each X's drop in R² when removed. Wording: an X "keeps a link
 * with Y when the others are held equal" or "loses it"; never a cause.
 */
@Component({
  selector: 'lx-relations-explain',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    IconComponent,
    ImageExportComponent,
    IndicatorSelectComponent,
    MatButton,
    MatCheckboxModule,
    MatIconButton,
    RouterLink,
    ScrollHintDirective,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './relations-explain.component.html',
  styleUrl: './relations-explain.component.scss',
})
export class RelationsExplainComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly config = inject(APP_CONFIG);

  readonly set = input.required<PreparedRelations>();
  readonly y = input<string | null>(null);
  readonly xs = input<readonly string[]>([]);
  readonly within = input(false);
  readonly controls = input(false);

  readonly yChange = output<string>();
  readonly xsChange = output<readonly string[]>();
  readonly withinChange = output<boolean>();
  readonly controlsChange = output<boolean>();

  protected readonly appName = this.config.appName;
  protected readonly notes = relationNotes(this.config.appName);
  protected readonly max = MAX_EXPLAIN;

  private readonly options = computed(
    () => new Map(this.catalog.indicatorOptions().map((o) => [o.key, o] as const)),
  );
  protected readonly level = computed(() => this.set().artifact.level as GeoLevel);
  protected readonly levelName = computed(() => this.catalog.levelName(this.level()));
  protected readonly hasParents = computed(() => hasParents(this.set()));

  private readonly groups = computed(() => {
    const set = this.set();
    return groupIndicators(this.catalog.indicatorOptions().filter((o) => set.byKey.has(o.key)));
  });
  protected readonly yGroups = computed(() => this.groups());

  /** What the X picker at `index` offers (−1: the "add" picker): not Y, not another X, no forbidden pair. */
  private groupsWithout(index: number) {
    const set = this.set();
    const others = [this.y(), ...this.xs().filter((_, i) => i !== index)].filter(
      (k): k is string => !!k,
    );
    return filterGroups(this.groups(), (key) => {
      const side = set.byKey.get(key)?.indicator;
      return (
        !!side &&
        !others.includes(key) &&
        !others.some((o) => relationForbidden(side, set.byKey.get(o)!.indicator))
      );
    });
  }
  protected readonly addGroups = computed(() => this.groupsWithout(-1));
  /** Each X's choices, kept between renders: a new list would start its picker again from the first rows. */
  protected readonly xGroups = computed(() => this.xs().map((_, i) => this.groupsWithout(i)));

  /** The controls held: those that do not concern Y or an X (a side is the control, of its dataset or family). */
  protected readonly heldControls = computed<readonly PreparedControl[]>(() => {
    if (!this.controls()) {
      return [];
    }
    const set = this.set();
    const sides = [this.y(), ...this.xs()]
      .filter((k): k is string => !!k)
      .map((k) => set.byKey.get(k)!.indicator);
    return set.controls.filter((c) => !!c.prepared && sides.every((s) => controlApplies(c, s)));
  });
  protected readonly controlsLine = computed(() =>
    this.heldControls()
      .map((c) => controlName(c.id))
      .join(', '),
  );

  protected readonly result = computed<ExplainResult | null>(() => {
    const set = this.set();
    const y = this.y();
    const xs = this.xs();
    if (!y || xs.length === 0) {
      return null;
    }
    return explain({
      y: set.byKey.get(y)!.indicator.values,
      xs: xs.map((k) => set.byKey.get(k)!.indicator.values),
      controls: this.heldControls().map((c) => c.prepared!.indicator.values),
      groups: this.within() && this.hasParents() ? set.artifact.parents : null,
    });
  });

  protected readonly yName = computed(() => {
    const y = this.y();
    return y ? this.nameOf(y) : '';
  });

  protected readonly terms = computed<readonly TermView[]>(() => {
    const set = this.set();
    const result = this.result();
    const y = this.y();
    if (!result || !y) {
      return [];
    }
    const ySide = set.byKey.get(y)!.indicator;
    return this.xs().map((key, i): TermView => {
      const term = result.terms[i];
      const side = set.byKey.get(key)!.indicator;
      const name = this.nameOf(key);
      return {
        key,
        order: i + 1,
        name,
        period: formatPeriod(side.period),
        icon: indicatorIcon(side.indicatorId, side.category, side.datasetId),
        rho: formatNumber(term.rho, 2),
        partial: formatNumber(term.partial, 2),
        partialValue: term.partial ?? 0,
        verdict: result.status === 'ok' ? explainVerdictLabel(explainVerdict(term)) : '',
        step: formatNumber(term.step, 2),
        drop: formatNumber(term.drop, 3),
        to2d: pairLink(set.artifact.level, side, ySide),
        removeLabel: $localize`:Accessible name of the button that removes an indicator from Explain…; NAME is the indicator@@relations.explain.remove:Remove ${name}:name:`,
      };
    });
  });

  /** Why there is no model (too few places, an X that does not vary or that repeats others); null when there is one. */
  protected readonly problem = computed<string | null>(() => {
    const result = this.result();
    if (!result || result.status === 'ok') {
      return null;
    }
    const n = formatNumber(result.n);
    switch (result.status) {
      case 'too-few':
        return $localize`:Notice of Explain…, too few places have every value@@relations.explain.tooFew:Only ${n}:n: places have every value; a model needs at least 30.`;
      case 'constant': {
        if (result.constantY) {
          const name = this.yName();
          return $localize`:Notice of Explain…, the main indicator does not vary over the places used@@relations.explain.constantY:The main indicator has the same value at every place: ${name}:name:. Choose another to continue.`;
        }
        const names = result.constant.map((i) => this.nameOf(this.xs()[i])).join(', ');
        return $localize`:Notice of Explain…, an indicator does not vary over the places used@@relations.explain.constant:Same value at every place: ${names}:names:. Remove to continue.`;
      }
      default: {
        const names = result.collinear.map((i) => this.nameOf(this.xs()[i])).join(', ');
        return $localize`:Notice of Explain…, an indicator repeats the ones before it (collinear)@@relations.explain.collinear:Adds nothing to the indicators before it: ${names}:names:. Remove or replace to continue.`;
      }
    }
  });

  protected readonly summary = computed(() => {
    const result = this.result();
    if (!result || result.status !== 'ok') {
      return '';
    }
    const n = formatNumber(result.n);
    const r2 = formatNumber(result.rSquared, 2);
    return $localize`:Summary line of Explain…; N places, R2 the share of the outcome's rank variation the indicators account for together@@relations.explain.summary:${n}:n: places with every value · R² of all together ${r2}:r2:: the share of the differences in ranking they account for, from 0 to 1`;
  });
  protected readonly baseLine = computed(() => {
    const base = this.result()?.base;
    if (base === null || base === undefined) {
      return '';
    }
    const controls = this.controlsLine();
    const r2 = formatNumber(base, 2);
    return $localize`:Line of Explain…, the controls held in every model and the R² they give alone@@relations.explain.base:Held in every model: ${controls}:controls: (R² alone ${r2}:r2:)`;
  });

  /** The sources of Y and the X's, each once. */
  protected readonly sources = computed<readonly SourceInfo[]>(() => {
    const ids = new Set(
      [this.y(), ...this.xs()]
        .filter((k): k is string => !!k)
        .map((k) => this.set().byKey.get(k)!.indicator.datasetId),
    );
    const sourceIds = [
      ...new Set([...ids].flatMap((id) => this.catalog.dataset(id)?.sourceIds ?? [])),
    ];
    return this.catalog.sources(sourceIds);
  });
  protected readonly attribution = computed(() => this.set().artifact.credits?.attribution ?? '');
  protected readonly yNotes = computed(() => traitNotes(this.option(this.y() ?? '')?.indicator));

  protected readonly imageFooter = computed<ImageFooter | null>(() => {
    if (this.terms().length === 0 || this.result()?.status !== 'ok') {
      return null;
    }
    const name = this.yName();
    const level = this.levelName();
    return {
      title: $localize`:Title under a downloaded image of Explain…; NAME is the outcome, LEVEL a level such as county@@relations.explain.imageTitle:${name}:indicator: set against several indicators at once, by ${level}:level:`,
      computed: true,
      notes: [this.summary(), this.baseLine()].filter((t) => !!t),
      caveats: [...this.notes, ...this.yNotes()],
      attributions: [
        ...new Set(
          this.sources()
            .map((s) => s.attribution)
            .filter((a) => !!a),
        ),
      ],
      disclaimer: dataDisclaimer(this.appName),
    };
  });

  private option(key: string): IndicatorOption | undefined {
    return this.options().get(key);
  }

  private nameOf(key: string): string {
    return this.option(key)?.indicator.name ?? key;
  }

  protected barStyle(value: number): Record<string, string> {
    const w = Math.min(1, Math.abs(value)) * 50;
    return value >= 0 ? { left: '50%', width: `${w}%` } : { left: `${50 - w}%`, width: `${w}%` };
  }

  protected setY(key: string): void {
    this.yChange.emit(key);
  }

  protected setX(index: number, key: string): void {
    const next = [...this.xs()];
    next[index] = key;
    this.xsChange.emit(next);
  }

  protected addX(key: string): void {
    if (this.xs().length < MAX_EXPLAIN && !this.xs().includes(key)) {
      this.xsChange.emit([...this.xs(), key]);
    }
  }

  protected removeX(index: number): void {
    this.xsChange.emit(this.xs().filter((_, i) => i !== index));
  }

  protected setWithin(on: boolean): void {
    this.withinChange.emit(on);
  }

  protected setControls(on: boolean): void {
    this.controlsChange.emit(on);
  }

  protected exportCsv(): void {
    const result = this.result();
    const y = this.y();
    if (!result || !y || result.status !== 'ok') {
      return;
    }
    const set = this.set();
    const header = [
      'order',
      'dataset',
      'indicator',
      'name',
      'period',
      'rho_alone',
      'partial_rho',
      'verdict',
      'r2_after_adding',
      'r2_drop_when_removed',
    ];
    const rows = this.xs().map((key, i) => {
      const side = set.byKey.get(key)!.indicator;
      const term = result.terms[i];
      return [
        i + 1,
        side.datasetId,
        side.indicatorId,
        this.nameOf(key),
        side.period,
        term.rho?.toFixed(4) ?? '',
        term.partial?.toFixed(4) ?? '',
        explainVerdict(term),
        term.step?.toFixed(4) ?? '',
        term.drop?.toFixed(4) ?? '',
      ];
    });
    const ySide = set.byKey.get(y)!.indicator;
    const level = this.level();
    const datasetIds = [
      ...new Set([y, ...this.xs()].map((k) => set.byKey.get(k)!.indicator.datasetId)),
    ];
    const parts = datasetIds.flatMap((id) => {
      const dataset = this.catalog.dataset(id);
      return dataset
        ? [
            datasetCredit(dataset, this.catalog.sources(dataset.sourceIds), {
              appName: this.appName,
              levels: [level],
              levelName: (l) => this.catalog.levelName(l),
            }),
          ]
        : [];
    });
    const name = this.yName();
    const levelName = lowerFirst(this.levelName());
    const notes = [
      ...this.notes,
      $localize`:CSV note of Explain…, what the table holds@@relations.explain.csv.what:Main indicator ${name}:indicator: (${ySide.datasetId}:dataset:/${ySide.indicatorId}:id:, ${ySide.period}:period:) per ${levelName}:level:: least squares of its percentile rank on the ranks of the indicators listed, over the places with every value; rho_alone is each one's ρ with the main indicator; partial_rho holds all the others; verdict keeps (at least 0.1), turns (at least 0.1, the other sign than alone), loses (under 0.1) or none (under 0.1, alone too); r2_after_adding in the order listed; r2_drop_when_removed is how much R² falls without it.`,
      this.summary(),
      ...(this.baseLine() ? [this.baseLine()] : []),
      ...(this.within() && this.hasParents()
        ? [
            $localize`:CSV note of Explain…, ranks demeaned within parent places@@relations.explain.csv.within:Ranks compared inside each larger area (each place's rank minus the mean rank of its area).`,
          ]
        : []),
      ...new Set([y, ...this.xs()].flatMap((k) => traitNotes(this.option(k)?.indicator))),
      ...creditLines(credits(parts, this.appName)),
    ];
    downloadCsv(`relations-explain-${ySide.indicatorId}-${level}.csv`, header, rows, notes);
  }
}
