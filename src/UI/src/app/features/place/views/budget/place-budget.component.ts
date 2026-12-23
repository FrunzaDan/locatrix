import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { forkJoin, of } from 'rxjs';
import { formatNumber, formatValue } from '../../../../core/i18n/format';
import { listInWords, lowerFirst } from '../../../../core/i18n/text';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { valueOf } from '../../../../core/stores/resource-value';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceArtifact } from '../../../../interfaces/place';
import { flagLegend, valueFlag } from '../../../../shared/analytics/flags';
import { ObservationStore } from '../../../../shared/analytics/observation-store.service';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { sourcesOfYears } from '../../source-years';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { placeViewTitle } from '../place-views';
import {
  budgetPerHead,
  budgetSums,
  budgetYears,
  fileReader,
  LeftOutYear,
  othersTogether,
  populationRef,
  sizeOf,
  splitBudget,
} from './budget';

/**
 * The written view "budget" of a place (ADR-0104): of every hundred the local budget spends, how many go where. Everything
 * comes from the place's own file; the comparison with other places loads one year of the budgets (and, for places of
 * similar size, one year of population) when the visitor asks for it, and then shows that year on both sides.
 */
@Component({
  selector: 'lx-place-budget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, SourceChipComponent],
  templateUrl: './place-budget.component.html',
  styleUrl: './place-budget.component.scss',
})
export class PlaceBudgetComponent {
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);

  protected readonly title = placeViewTitle('budget');
  protected readonly view = computed(() => this.content.view('budget'));
  private readonly read = computed(() => fileReader(this.file()));

  protected readonly total = computed(() => this.view()?.figures[0]?.refs[0]);
  private readonly unit = computed(
    () => this.catalog.indicatorOption(this.total())?.indicator.unit ?? '',
  );
  protected readonly years = computed(() => {
    const view = this.view();
    return view ? budgetYears(view, this.file()) : { used: [], leftOut: [] };
  });

  // The comparison: asked for with the button, one year on both sides. Another place starts with its own figures.
  protected readonly comparing = linkedSignal({
    source: () => this.place().id,
    computation: () => false,
  });
  protected readonly compareLabel = computed(() =>
    this.years().used.length > 0 && this.file().peers.count > 1
      ? (this.view()?.text(`compare-${this.place().level}`) ?? '')
      : '',
  );
  protected readonly othersLabel = computed(
    () => this.view()?.text(`others-${this.place().level}`) ?? '',
  );
  protected readonly othersFile = rxResource({
    params: () => {
      const total = this.total();
      const year = this.years().used.at(-1);
      const people = this.view() && populationRef(this.view()!);
      const band = this.file().peers.band;
      return this.comparing() && total && year
        ? { budget: total.datasetId, year, people: band && people, peopleYear: band?.period ?? '' }
        : undefined;
    },
    stream: ({ params: p }) =>
      forkJoin({
        budgets: this.observations.years(p.budget, [p.year]),
        people: p.people
          ? this.observations.years(p.people.datasetId, [p.peopleYear])
          : of(undefined),
      }),
  });
  protected readonly others = computed(() => {
    const view = this.view();
    const loaded = valueOf(this.othersFile);
    const year = this.years().used.at(-1);
    if (!view || !loaded || !year || !this.comparing()) {
      return undefined;
    }
    const { id, level } = this.place();
    const { budgets, people } = loaded;
    const ref = populationRef(view);
    const peopleOf = (place: string) =>
      ref && people?.value(ref.indicatorId, place, this.file().peers.band?.period ?? '');
    const size = people ? sizeOf(view, peopleOf(id) ?? NaN) : undefined;
    const ids = this.geography
      .atLevel(level)
      .map((e) => e.id)
      .filter((other) => {
        const n = people ? peopleOf(other) : undefined;
        return other !== id && (!people || (n !== undefined && !!size && sizeOf(view, n) === size));
      });
    const together = othersTogether(
      view,
      ids,
      year,
      (other) => (r, period) => budgets.value(r.indicatorId, other, period),
    );
    return { ...together, size };
  });
  /** The comparison is on screen: the figures are those of its one year. */
  protected readonly compared = computed(() => (this.others()?.sums ? this.others() : undefined));

  protected readonly shownYears = computed(() => {
    const { used } = this.years();
    return this.compared() ? used.slice(-1) : used;
  });
  private readonly sums = computed(() => {
    const view = this.view();
    return view ? budgetSums(view, this.shownYears(), this.read()) : null;
  });
  protected readonly split = computed(() => {
    const view = this.view();
    const sums = this.sums();
    return view && sums ? splitBudget(view, sums, this.compared()?.sums ?? null) : null;
  });

  protected readonly yearsText = computed(() => listInWords(this.shownYears()));
  protected readonly hundred = computed(() => formatValue(100, this.unit()));
  protected readonly totalText = computed(() => this.amount(this.split()?.total ?? 0));
  protected readonly perHead = computed(() => {
    const view = this.view();
    const sums = this.sums();
    const value = view && sums ? budgetPerHead(view, sums, this.shownYears(), this.read()) : null;
    return value === null ? '' : formatValue(value, this.unit());
  });
  /** What the figures add up: a place with several budgets, or a higher level that holds more than one place. */
  protected readonly levelNote = computed(() => {
    const { id, level } = this.place();
    const several = this.view()?.text(`budgets-${id}`);
    if (several) {
      return several;
    }
    return this.geography.children(id).length > 1
      ? (this.view()?.text(`about-${level}`) ?? '')
      : '';
  });
  /** Separated by ";": a name can hold an "and" or a comma itself. */
  protected readonly restLabels = computed(() =>
    (this.split()?.rest?.labels ?? []).map(lowerFirst).join('; '),
  );
  protected readonly zeroText = computed(() =>
    this.compared() ? '' : (this.split()?.zero ?? []).map(lowerFirst).join('; '),
  );
  /** What else the country says of the places compared with, by level. */
  protected readonly comparedNote = computed(
    () => this.view()?.text(`compared-${this.place().level}`) ?? '',
  );
  protected readonly comparedWith = computed(() => {
    const others = this.compared();
    if (!others) {
      return '';
    }
    const count = this.catalog.levelCount(this.place().level, others.count);
    const { from, to } = others.size ?? {};
    if (from && to !== undefined) {
      return $localize`:Under a budget chart, the places it is compared with; count is e.g. 1,567 municipalities, to is e.g. 4,999 people@@placeBudget.comparedRange:Compared with ${count}:count:, each with ${formatNumber(from)}:from: to ${formatValue(to, 'persons')}:to: registered.`;
    }
    if (to !== undefined) {
      return $localize`:Under a budget chart, the places it is compared with; to is e.g. 1,999 people@@placeBudget.comparedMost:Compared with ${count}:count:, each with at most ${formatValue(to, 'persons')}:to: registered.`;
    }
    if (from) {
      return $localize`:Under a budget chart, the places it is compared with; from is e.g. 500,000 people@@placeBudget.comparedLeast:Compared with ${count}:count:, each with at least ${formatValue(from, 'persons')}:from: registered.`;
    }
    return $localize`:Under a budget chart, the places it is compared with; count is e.g. 41 counties@@placeBudget.comparedAll:Compared with ${count}:count:.`;
  });

  /** The flags the source put on the figures used, in its words; null for none. */
  protected readonly flags = computed(() => {
    const used = new Set(this.shownYears());
    const shown = new Set(
      this.view()
        ?.figures.filter((f) => f.group !== 'size')
        .flatMap((f) => f.refs.map((r) => `${r.datasetId} ${r.indicatorId}`)),
    );
    return flagLegend(
      this.file().datasets.flatMap((d) =>
        d.indicators
          .filter((i) => i.flags && shown.has(`${d.id} ${i.id}`))
          .flatMap((i) =>
            d.periods.flatMap((p, at) =>
              used.has(p) ? [valueFlag(this.catalog.dataset(d.id), i.flags?.[at])] : [],
            ),
          ),
      ),
    );
  });

  protected readonly budgetSources = computed(() =>
    sourcesOfYears(this.sourcesOf(this.total()?.datasetId), this.shownYears().map(Number)),
  );
  protected readonly people = computed(() => {
    const view = this.view();
    return view && (this.perHead() || this.compared()?.size) ? populationRef(view) : undefined;
  });
  protected readonly peopleSources = computed(() => this.sourcesOf(this.people()?.datasetId));

  /** The longest bar is the largest share on either side, so the bars start at 0 and can be compared. */
  private readonly longest = computed(() => {
    const split = this.split();
    const all = [...(split?.rows ?? []), ...(split?.rest ? [split.rest] : [])];
    return Math.max(1, ...all.flatMap((r) => [r.share, r.others ?? 0]));
  });

  protected width(share: number): number {
    return Math.min(100, Math.max(0, (100 * share) / this.longest()));
  }

  /** "25 lei": how many of each hundred, whole; more than nothing is never written as 0. */
  protected ofHundred(share: number): string {
    const whole = Math.round(share);
    if (whole === 0 && share > 0) {
      const one = formatValue(1, this.unit());
      return $localize`:How many of each hundred go to a small part of a budget; one is e.g. 1 leu@@placeBudget.underOne:less than ${one}:one:`;
    }
    return formatValue(whole === 0 ? 0 : whole, this.unit());
  }

  protected amount(value: number): string {
    return formatValue(Math.round(value), this.unit());
  }

  protected leftOutText({ year, why }: LeftOutYear): string {
    return why === 'withheld'
      ? $localize`:Why a year is not in a place's budget figures (a total smaller than its own lines is hidden, ADR-0102)@@placeBudget.withheld:${year}:year: is not counted: the total in the source is missing or smaller than the amounts it is made of, so we do not show it.`
      : $localize`:Why a year is not in a place's budget figures (an amount is missing)@@placeBudget.missing:${year}:year: is not counted: the source does not list all the amounts for this place.`;
  }

  protected toggle(): void {
    if (this.othersFile.error()) {
      this.othersFile.reload();
    } else {
      this.comparing.update((on) => !on);
    }
  }

  private sourcesOf(datasetId: string | undefined) {
    return this.catalog.sources(this.catalog.dataset(datasetId ?? '')?.sourceIds ?? []);
  }
}
