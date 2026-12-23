import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IconName, isIconName } from '../../../../core/config/icons.constants';
import { formatPeriod, formatValue } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { SourceInfo } from '../../../../interfaces/catalog';
import { GeoEntity } from '../../../../interfaces/geography';
import { SparklineComponent } from '../../../../shared/charts/sparkline/sparkline.component';
import { categoryIcon } from '../../../../shared/indicators/data-icons';
import { isRate } from '../../../../shared/indicators/indicator-traits';
import { topicIcon } from '../../../../shared/indicators/topic-icons';
import { KnowledgeService, Theme, ThemeStep } from '../../../../shared/knowledge/knowledge.service';
import { PlacePreviewDirective } from '../../../../shared/place-preview/place-preview.directive';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../../../shared/ui/value-flag/value-flag.component';
import { AppLink, correlationLink } from '../../../../shared/url/app-links';
import { ValueDetailsButtonComponent } from '../../../../shared/value-details/value-details-button.component';
import { RowView } from '../../place-dataset.component';
import { SectionView } from '../../place-page.views';
import { decimalsApart } from '../../place-row-view';
import { answerOf, questionOf, sinceOf, StepQuestion, themeRows, yearsSpan } from './place-themes';

/** One step as the chain shows it, already in words. */
interface StepView {
  readonly step: ThemeStep;
  /** What the step counts, else the category of its answer; none for a step with neither. */
  readonly icon: IconName | null;
  readonly view: RowView | null;
  readonly sources: readonly SourceInfo[];
  readonly since: string | null;
  /** "Higher than Romania (15.9 %)". */
  readonly comparison: string | null;
  readonly question: {
    readonly title: string;
    readonly here: string;
    readonly open: AppLink;
  } | null;
  /** Whether the knowledge file connects the figure to others. */
  readonly connected: boolean;
  /** Why no figure is shown when the app withholds some at this level (ADR-0102); null: no source publishes one. */
  readonly withheld: string | null;
}

/**
 * "Understand this place" on the Overview (ADR-0100): a question about the place (schools, health, jobs, homes), answered step
 * by step with its own published values. Each step says the value and its year, where it sits among the places of the
 * level and among those of its size, how it stood years earlier, and a question written about it with the place's other figure. Fixed
 * sentences filled with values the category tabs show too; no verdict, no cause, no written conclusion. A step without
 * a value says so; a county's value is named as the county's. Nothing shows where the country publishes no themes.
 */
@Component({
  selector: 'lx-place-themes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    PlacePreviewDirective,
    RouterLink,
    SourceChipComponent,
    SparklineComponent,
    ValueDetailsButtonComponent,
    ValueFlagComponent,
  ],
  templateUrl: './place-themes.component.html',
  styleUrl: './place-themes.component.scss',
})
export class PlaceThemesComponent {
  readonly place = input.required<GeoEntity>();
  readonly sections = input.required<readonly SectionView[]>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly knowledge = inject(KnowledgeService);
  private readonly router = inject(Router);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);

  constructor() {
    this.knowledge.load();
    this.content.loadExamples();
  }

  protected readonly themes = this.knowledge.themes;
  protected readonly loading = computed(() => this.knowledge.loading() && !this.themes().length);
  protected readonly failed = this.knowledge.failed;

  /** The theme shown: the one the address names (`topic`), so a link opens it; none or an unknown one, the first. */
  protected readonly theme = computed(
    () => this.themes().find((t) => t.id === this.query()?.get('topic')) ?? this.themes()[0],
  );

  private readonly rows = computed(() => themeRows(this.sections()));

  protected readonly steps = computed<StepView[]>(() => {
    const rows = this.rows();
    const steps = this.theme()?.steps ?? [];
    const about = {
      level: this.place().level,
      templates: this.content.correlationTemplates() ?? [],
      themeConcepts: new Set(steps.map((s) => s.concept.id)),
      conceptOf: (key: string) => this.knowledge.index()?.conceptOf.get(key)?.id,
    };
    const used = new Set<string>();
    return steps.map((step) => {
      const view = answerOf(step.concept, rows);
      const question =
        view && !view.from ? questionOf(step.concept, rows, { ...about, used }) : null;
      if (question) {
        used.add(question.template.id);
      }
      return {
        step,
        icon: topicIcon(step.concept.id) ?? (view ? categoryIcon(view.row.dataset.category) : null),
        view,
        sources: view ? this.catalog.sources(view.row.dataset.sourceIds) : [],
        comparison: view ? comparisonOf(view) : null,
        since: view ? sinceText(view) : null,
        question: question ? questionView(question) : null,
        connected: !!view && this.isConnected(view),
        withheld: !view && step.none && this.isPublishedHere(step) ? step.none : null,
      };
    });
  });
  protected readonly hasQuestion = computed(() => this.steps().some((s) => s.question));

  /** "These figures are from different years (2021 to 2026)…"; null when they are close. */
  protected readonly yearsText = computed(() => {
    const span = yearsSpan(this.steps().map((s) => s.view));
    if (!span) {
      return null;
    }
    const from = String(span.from);
    const to = String(span.to);
    return $localize`:Under a theme's values on a place's page when their years lie 3 or more apart; FROM and TO are years@@placeThemes.note.years:These figures are from different years (${from}:from: to ${to}:to:), so they do not describe one moment.`;
  });

  /** At the level of the place the value is of: the county's for a county's value. */
  private isConnected({ row, from }: RowView): boolean {
    const ref = { datasetId: row.dataset.id, indicatorId: row.indicator.id };
    return this.knowledge.isConnected(ref, from?.level ?? this.place().level);
  }

  /** A leading figure of the step is published for places of this level, so its absence here is a withheld value. */
  private isPublishedHere({ concept }: ThemeStep): boolean {
    const { level } = this.place();
    const ids = new Set(concept.lead.map((key) => key.split('/')[0]));
    return this.catalog.datasets().some((d) => ids.has(d.id) && d.geoLevels.includes(level));
  }

  protected pick(theme: Theme): void {
    void this.router.navigate([], {
      queryParams: { topic: theme.id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected retry(): void {
    this.knowledge.retry();
  }

  protected iconOf(theme: Theme): IconName {
    return isIconName(theme.icon) ? theme.icon : 'hub';
  }
}

/** The comparison with the country's own value beside it, so the reader sees how far apart they are. */
function comparisonOf(view: RowView): string | null {
  const { comparison, latest } = view;
  const { indicator } = view.row;
  if (!comparison) {
    return null;
  }
  const country = latest?.countryValue;
  if (
    !latest ||
    country === undefined ||
    country === null ||
    comparison.national ||
    !isRate(indicator)
  ) {
    return comparison.text;
  }
  const { reference } = decimalsApart(latest.value, country, indicator.decimals);
  return `${comparison.text} (${formatValue(country, indicator.unit, reference)})`;
}

function sinceText(view: RowView): string | null {
  const since = sinceOf(view);
  if (!since) {
    return null;
  }
  const { unit, decimals } = view.row.indicator;
  const period = formatPeriod(since.from.period);
  const value = formatValue(since.from.value, unit, decimals);
  switch (since.direction) {
    case 'higher':
      return $localize`:In a theme on a place's page, the latest value is higher than an earlier one; PERIOD e.g. 2016, VALUE the earlier value with its unit@@placeThemes.since.higher:Higher than in ${period}:period: (${value}:value:)`;
    case 'lower':
      return $localize`:In a theme on a place's page, the latest value is lower than an earlier one; PERIOD e.g. 2016, VALUE the earlier value with its unit@@placeThemes.since.lower:Lower than in ${period}:period: (${value}:value:)`;
    default:
      return $localize`:In a theme on a place's page, the latest value reads the same as an earlier one; PERIOD e.g. 2016@@placeThemes.since.same:About the same as in ${period}:period:`;
  }
}

function questionView({ template, other }: StepQuestion): StepView['question'] {
  const name = other.row.indicator.name;
  const value = other.value;
  const period = other.period;
  const here = $localize`:In a theme on a place's page, under a question that names a second figure, that figure's value for the place; NAME the indicator, VALUE with its unit, PERIOD e.g. 2025@@placeThemes.question.here:The other figure here is ${value}:value: (${name}:name:, ${period}:period:)`;
  return {
    // Some titles name the subject only: the question itself then.
    title: template.title.endsWith('?') ? template.title : template.question,
    here: other.percentile ? `${here}. ${other.percentile}.` : `${here}.`,
    open: correlationLink(template.x.ref, template.y.ref, {
      level: template.level,
      xPeriod: template.x.period,
      yPeriod: template.y.period,
    }),
  };
}
