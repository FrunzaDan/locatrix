import { computed, Directive, inject, input } from '@angular/core';
import { formatValue } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { WrittenFigure, WrittenView } from '../../../core/stores/country-content';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { countOfText, countUnit, pooledText } from '../../../shared/analytics/small-groups';
import { budgetSums, budgetYears, fileReader, topBudgetParts } from '../views/budget/budget';
import { PlaceViewId } from '../views/place-views';
import { agesOf, examResults, plainReading, registeredPeople, Used } from './one-page';
import {
  agesSentence,
  birthsDeathsSentence,
  budgetSentence,
  examSentence,
  peopleNotes,
  peopleSentence,
  rankSentence,
} from './sheet-sentences';

/** The groups of the figures one sentence says together. */
export const COUNTED = ['births', 'deaths'];
/** How many parts of the budget are named; the rest is one line. */
const BUDGET_PARTS = 6;
/** How many of them the sentence names. */
const BUDGET_SAID = 3;

/** What on the place's page a sentence sums up: figures with a row each, or a written view. */
export type SaidOf =
  { readonly figures: readonly WrittenFigure[] } | { readonly view: PlaceViewId };

/** One subject of a place, said in words. */
export interface Said {
  readonly text: string;
  /** What the reader must know to read it right; '' when there is nothing to add. */
  readonly note: string;
  /** The datasets and years its numbers come from. */
  readonly used: readonly Used[];
  readonly of: SaidOf;
}

/**
 * A place in sentences (view `one-page`, ADR-0104), and the numbers they are filled with: the same on paper
 * (`lx-place-sheet`) and on the Overview (`lx-place-in-short`). Made from the place's own file, so it asks for nothing.
 */
@Directive()
export abstract class PlaceWords {
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact>();
  readonly view = input.required<WrittenView>();

  protected readonly catalog = inject(CatalogStore);
  protected readonly content = inject(ContentStore);
  protected readonly geography = inject(GeographyStore);
  protected readonly datasets = this.catalog.datasets;
  protected readonly agesView = computed(() => this.content.view('generations'));
  protected readonly isCountry = computed(() => this.place().id === this.geography.country()?.id);
  /** The catalog lists its levels coarse first. */
  protected readonly isFinest = computed(
    () => this.catalog.country()?.levels.at(-1)?.id === this.place().level,
  );

  protected readonly people = computed(() =>
    registeredPeople(this.view(), this.agesView(), this.file(), this.datasets()),
  );
  protected readonly ages = computed(() => agesOf(this.agesView(), this.file(), this.datasets()));

  protected readonly countryName = computed(() => this.geography.country()?.name ?? '');

  protected readonly exams = computed(() =>
    examResults(this.view(), this.file(), this.datasets(), this.isCountry()).map((exam) => {
      const { indicator } = exam.series;
      const unit = countUnit(this.catalog, indicator);
      const share = (v: number) => formatValue(v, indicator.unit, indicator.decimals);
      return {
        exam,
        said: examSentence(exam, unit),
        counts: countOfText(exam.counts, unit),
        share: share(exam.value),
        pooled: exam.pooled && pooledText(exam.pooled, unit, indicator),
        beside: exam.country === null ? '' : `${this.countryName()}: ${share(exam.country)}`,
      };
    }),
  );

  protected readonly birthsDeaths = computed(() => {
    const reading = (group: string) =>
      plainReading(this.view(), group, this.file(), this.datasets());
    return birthsDeathsSentence(reading('births'), reading('deaths'));
  });
  protected readonly budgetView = computed(() => this.content.view('budget'));
  protected readonly budget = computed(() => {
    const view = this.budgetView();
    const file = this.file();
    const top = topBudgetParts(view, file, BUDGET_PARTS);
    const unit = this.catalog.indicatorOption(view?.figures[0]?.refs[0])?.indicator.unit;
    if (!view || !top || unit === undefined) {
      return null;
    }
    const total = budgetSums(view, budgetYears(view, file).used, fileReader(file))?.total ?? 0;
    const { id, level } = this.place();
    // One place can hold several budgets (a capital and its districts); the country says which and what they are.
    const several = view.text(`budgets-${id}`);
    const one = this.isFinest() && !several;
    const about = several || (one ? '' : view.text(`about-${level}`));
    return {
      ...top,
      one,
      hundred: formatValue(100, unit),
      rest: 100 - top.parts.reduce((sum, p) => sum + p.perHundred, 0),
      total: formatValue(total, unit),
      notes: [about, view.text('who-pays')].filter((t) => t),
      said: budgetSentence({ ...top, parts: top.parts.slice(0, BUDGET_SAID) }, unit, one),
    };
  });

  /** The place in sentences, one item for each subject; what cannot be said is left out. */
  protected readonly said = computed((): Said[] => {
    const view = this.view();
    const people = this.people();
    const ages = this.ages();
    const first = people && peopleSentence(people);
    const exam = this.exams().find((e) => e.said);
    const budget = this.budget();
    // Births and deaths are of one year; the budget is one dataset over several.
    const counted = view.figures.filter((f) => COUNTED.includes(f.group ?? ''));
    const countedIn = plainReading(view, COUNTED[0], this.file(), this.datasets())?.period;
    const budgetId = this.budgetView()?.figures[0]?.refs[0]?.datasetId;
    const say = (
      text: string | null | undefined,
      note: string,
      used: readonly Used[],
      of: SaidOf,
    ): Said[] => (text ? [{ text: text.replaceAll(' %', '\u00a0%'), note, used, of }] : []);
    return [
      ...say(
        first &&
          [
            first,
            rankSentence(people, this.catalog.levelCount(this.place().level, people.rank?.of ?? 0)),
            ...peopleNotes(people),
          ]
            .filter((s) => s)
            .join(' '),
        view.text('registered'),
        people ? [people.used] : [],
        { figures: view.figures.filter((f) => f.group === 'people').slice(0, 1) },
      ),
      ...say(ages && agesSentence(ages), '', ages ? [ages.used] : [], { view: 'generations' }),
      ...say(
        this.birthsDeaths(),
        '',
        counted.flatMap((f) =>
          f.refs.map((r) => ({ datasetId: r.datasetId, periods: countedIn ? [countedIn] : [] })),
        ),
        { figures: counted },
      ),
      ...say(exam?.said, view.text('exams'), exam ? [exam.exam.used] : [], {
        figures: exam ? [exam.exam.figure] : [],
      }),
      ...say(
        budget?.said,
        budget?.notes.join(' ') ?? '',
        budget && budgetId ? [{ datasetId: budgetId, periods: budget.years }] : [],
        { view: 'budget' },
      ),
    ];
  });
}
