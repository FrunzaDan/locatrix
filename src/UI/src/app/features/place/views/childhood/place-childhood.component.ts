import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceArtifact } from '../../../../interfaces/place';
import { flagLegend } from '../../../../shared/analytics/flags';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../../../shared/ui/value-flag/value-flag.component';
import { PLACE_VIEW_ICONS, placeViewTitle } from '../place-views';
import {
  averageOf,
  birthYears,
  childhoodOf,
  childhoodYears,
  ClimateFigure,
  isApart,
  leadFigure,
  pickedBirthYear,
  SpanAverage,
  spanLength,
  YearSpan,
} from './childhood';
import { missingText, offeredText, recentText, spanText, thenText } from './childhood-texts';

/** The address's name for the birth year picked; it is stored nowhere else. */
const BORN_PARAM = 'childhood';

/**
 * "The climate of your childhood" (view `childhood`, ADR-0104): the average yearly number of hot days (frost days where
 * hot days are rare) in the years when the reader was a child, beside as many recent years, over a bar for every year.
 */
@Component({
  selector: 'lx-place-childhood',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, SourceChipComponent, ValueFlagComponent],
  templateUrl: './place-childhood.component.html',
  styleUrl: './place-childhood.component.scss',
})
export class PlaceChildhoodComponent {
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly router = inject(Router);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);

  protected readonly title = placeViewTitle('childhood');
  protected readonly icon = PLACE_VIEW_ICONS.childhood;

  protected readonly view = computed(() => this.content.view('childhood'));
  private readonly data = computed(() =>
    childhoodOf(this.view(), this.file(), this.catalog.datasets()),
  );

  /** Everything the card says for the birth year picked; null when no birth year can be compared. */
  protected readonly card = computed(() => {
    const data = this.data();
    if (!data) {
      return null;
    }
    const lead = leadFigure(data.figures);
    const offered = birthYears(data, lead);
    if (!offered) {
      return null;
    }
    const born = pickedBirthYear(this.query()?.get(BORN_PARAM), offered, data.years.to);
    const childhood = childhoodYears(born, data.ages);
    const then = averageOf(lead.values, childhood);
    const before = lead.stopsAtBreak ? lead.breakYear : null;
    const answer = (when: string, s: SpanAverage) => ({
      when,
      value: this.number(s.average, lead),
      missing: s.missing.length > 0 ? missingText(s) : '',
    });
    return {
      years: data.years,
      range: offeredText(offered, data.years.from),
      born,
      options: Array.from({ length: spanLength(offered) }, (_, i) => offered.from + i),
      lead,
      reason: lead === data.figures[0] ? '' : lead.text('leads'),
      then,
      answers: [
        answer(thenText(data.ages, childhood), then),
        answer(recentText(lead.recent, spanLength(data.ages), before), lead.recent),
      ],
      others: data.figures.filter((f) => f !== lead).map((f) => this.other(f, childhood)),
    };
  });

  /** The bars of the figure that comes first, in percent of the drawing, with the two spans marked. */
  protected readonly chart = computed(() => {
    const card = this.card();
    if (!card) {
      return null;
    }
    const { lead, then, years } = card;
    const slot = 100 / spanLength(years);
    const x = (year: number) => (year - years.from) * slot;
    const top = Math.max(...lead.values.map((v) => v.value), 1);
    const within = (year: number, s: YearSpan) => year >= s.from && year <= s.to;
    const mark = (s: SpanAverage) => ({
      years: spanText(s),
      text: this.number(s.average, lead),
      left: x(s.from),
      width: spanLength(s) * slot,
      bottom: s.average === null ? null : (s.average / top) * 100,
    });
    return {
      bars: lead.values.map((v) => ({
        year: v.year,
        x: x(v.year) + slot * 0.1,
        width: slot * 0.8,
        height: (v.value / top) * 100,
        compared: within(v.year, then) || within(v.year, lead.recent),
      })),
      spans: [mark(then), mark(lead.recent)],
      near: lead.recent.from - then.to <= 3,
      breakAt: lead.breakYear === null ? null : x(lead.breakYear),
    };
  });

  /** Every year of every figure, newest first: what the bars show, in numbers. */
  protected readonly rows = computed(() => {
    const card = this.card();
    const figures = this.data()?.figures ?? [];
    if (!card) {
      return [];
    }
    return Array.from({ length: spanLength(card.years) }, (_, i) => {
      const year = card.years.to - i;
      return {
        year,
        cells: figures.map((f) => {
          const found = f.values.find((v) => v.year === year);
          return { id: f.id, text: this.number(found?.value, f), flag: found?.flag ?? null };
        }),
      };
    });
  });
  protected readonly heads = computed(() => this.data()?.figures ?? []);
  /** The source's own words about its flags, the break included. */
  protected readonly flags = computed(() =>
    flagLegend(this.heads().flatMap((f) => f.values.map((v) => v.flag))),
  );
  protected readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.heads().flatMap((f) => f.sourceIds))]),
  );

  private number(value: number | null | undefined, figure: ClimateFigure): string {
    return formatNumber(value, figure.decimals);
  }

  /** A figure that does not come first: one line with its two averages, or why there is none. */
  private other(figure: ClimateFigure, childhood: YearSpan) {
    const apart = isApart(figure, childhood);
    const then = averageOf(figure.values, childhood);
    const missing = [...then.missing, ...figure.recent.missing];
    return {
      figure,
      missing: apart && missing.length > 0 ? missingText({ missing }) : '',
      then: apart ? this.number(then.average, figure) : null,
      thenYears: spanText(then),
      now: this.number(figure.recent.average, figure),
      nowYears: spanText(figure.recent),
    };
  }

  protected pick(event: Event): void {
    void this.router.navigate([], {
      queryParams: { [BORN_PARAM]: (event.target as HTMLSelectElement).value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
