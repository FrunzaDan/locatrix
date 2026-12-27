import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { SourceInfo } from '../../../../interfaces/catalog';
import { PlaceArtifact } from '../../../../interfaces/place';
import { flagLegend } from '../../../../shared/analytics/flags';
import { eventText } from '../../../../shared/charts/key-events';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { placeValueAnchor } from '../../../../shared/url/app-links';
import { sourcesUsed, Used } from '../../sheet/one-page';
import { peopleSentence } from '../../sheet/sheet-sentences';
import { CHILDHOOD_PARAM, SpanAverage, spanLength } from '../childhood/childhood';
import { missingText, offeredText, recentText, thenText } from '../childhood/childhood-texts';
import {
  comparisonText,
  cutText,
  differenceText,
  endsEarlyText,
  riseText,
} from '../generations/generation-texts';
import { BORN_PARAM } from '../generations/generations';
import { PlaceViewId } from '../place-views';
import { PlaceViewsService } from '../place-views.service';
import {
  birthYearOf,
  climateFact,
  generationFact,
  livedEvents,
  peopleFact,
  placeYears,
  YEARS_PARAM,
} from './years';
import {
  belowText,
  generationLabel,
  littleText,
  peopleLabel,
  rangeText,
  tooFewText,
  turnedText,
  wrongText,
} from './years-texts';

/** A link to the whole view a fact is taken from, on a tab of the same page. */
interface Lead {
  readonly text: string;
  readonly query: Params;
  readonly fragment: string;
}

interface Fact {
  readonly id: 'generation' | 'people' | 'climate';
  readonly label: string;
  readonly lines: readonly string[];
  readonly note: string;
  /** False when the lines only say why there is nothing to compare. */
  readonly said: boolean;
  readonly sources: readonly SourceInfo[];
  readonly lead: Lead | null;
}

/**
 * "Your years here" on the Overview (ADR-0138): the reader's year of birth, then what the place's own file says about the
 * place in those years, in the words and by the rules of the views `generations`, `childhood` and `one-page`. The year is
 * in the address only. It asks for nothing.
 */
@Component({
  selector: 'lx-place-years',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, SourceChipComponent],
  templateUrl: './place-years.component.html',
  styleUrl: './place-years.component.scss',
})
export class PlaceYearsComponent {
  readonly file = input.required<PlaceArtifact | null>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly placeViews = inject(PlaceViewsService);
  private readonly router = inject(Router);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);

  private readonly generationsView = computed(() => this.content.view('generations'));
  private readonly childhoodView = computed(() => this.content.view('childhood'));
  private readonly onePageView = computed(() => this.content.view('one-page'));

  private readonly years = computed(() => {
    const file = this.file();
    return file
      ? placeYears({
          file,
          datasets: this.catalog.datasets(),
          generations: this.generationsView(),
          childhood: this.childhoodView(),
          onePage: this.onePageView(),
        })
      : null;
  });
  protected readonly offered = computed(() => this.years()?.offered ?? null);
  protected readonly born = computed(() =>
    birthYearOf(this.query()?.get(YEARS_PARAM), this.offered()),
  );

  /** What the field holds when it is no year to show, so it is not taken away while the reader corrects it. */
  private readonly wrong = signal<string | null>(null);
  protected readonly mistaken = computed(() => this.born() === null && this.wrong() !== null);
  protected readonly shown = computed(() => String(this.born() ?? this.wrong() ?? ''));
  protected readonly hint = computed(() => {
    const offered = this.offered();
    return !offered ? '' : this.mistaken() ? wrongText(offered) : rangeText(offered);
  });

  protected readonly facts = computed((): Fact[] => {
    const born = this.born();
    return born === null
      ? []
      : [this.generation(born), this.people(born), this.climate(born)].filter((f) => f !== null);
  });
  /** Said in place of a full card: fewer than two facts. */
  protected readonly little = computed(() => {
    const born = this.born();
    return born !== null && this.facts().filter((f) => f.said).length < 2 ? littleText(born) : '';
  });
  /** Read out politely; the facts themselves are too long to be. */
  protected readonly status = computed(() => {
    const born = this.born();
    return born === null ? '' : this.little() || belowText(born);
  });
  protected readonly events = computed(() => {
    const born = this.born();
    return born === null
      ? []
      : livedEvents(this.content.events(), born).map(({ event, turned }) => ({
          id: event.id,
          text: eventText(event),
          turned: turnedText(turned),
          sourceName: event.sourceName,
          sourceUrl: event.sourceUrl,
        }));
  });
  /** What the figures shown count, in the views' own words. */
  protected readonly counts = computed(() => {
    const said = new Set(this.facts().flatMap((f) => (f.said ? [f.id] : [])));
    return [
      ...(said.has('generation') || said.has('people')
        ? [this.generationsView()?.text('registered')]
        : []),
      ...(said.has('climate')
        ? [this.childhoodView()?.text('break'), this.childhoodView()?.text('grid')]
        : []),
    ].filter((t): t is string => !!t);
  });

  private generation(born: number): Fact | null {
    const years = this.years();
    const fact = years && generationFact(years, born);
    const latest = years?.ages?.years.at(-1);
    if (!fact || latest === undefined) {
      return null;
    }
    const { generation, compared } = fact;
    const openFrom = years.ages?.bands.find((b) => b.to === null)?.from;
    const datasetId = this.generationsView()?.figures.find((f) => f.group === 'age')?.refs[0]
      .datasetId;
    return {
      id: 'generation',
      label: generationLabel(fact),
      lines: [
        compared.small
          ? tooFewText(fact)
          : `${comparisonText(compared, latest)} ${differenceText(compared)}`,
      ],
      note: [
        generation.endsEarly && openFrom !== undefined ? endsEarlyText(generation, openFrom) : '',
        flagLegend([compared.then.flag, compared.now.flag]) ?? '',
      ]
        .filter((t) => t)
        .join(' '),
      said: !compared.small,
      sources: this.sources({
        datasetId: datasetId ?? '',
        periods: [compared.then.year, compared.now.year].map(String),
      }),
      lead: this.leadTo('generations', { [BORN_PARAM]: generation.id }),
    };
  }

  private people(born: number): Fact | null {
    const years = this.years();
    const fact = years && peopleFact(years, born);
    const figure = this.onePageView()?.figures.find((f) => f.group === 'people');
    if (!fact || !figure || !years.people) {
      return null;
    }
    const [ref] = figure.refs;
    const base = { id: 'people', label: peopleLabel() } as const;
    const name = figure.label ?? this.catalog.indicatorOption(ref)?.indicator.name;
    const lead = name ? { text: name, query: {}, fragment: placeValueAnchor(ref) } : null;
    if ('split' in fact) {
      const { split } = fact;
      return {
        ...base,
        lines: [cutText(split)],
        note: '',
        said: false,
        sources: this.sources({
          datasetId: ref.datasetId,
          periods: [split.fromYear, split.toYear].map(String),
        }),
        lead,
      };
    }
    const { people } = fact;
    const text = peopleSentence(people);
    return text
      ? {
          ...base,
          lines: [text.replaceAll(' %', '\u00a0%')],
          note: people.rise ? riseText(people.rise) : '',
          said: true,
          sources: this.sources({
            datasetId: ref.datasetId,
            periods: [people.years[0].year, people.now?.year ?? 0].map(String),
          }),
          lead,
        }
      : null;
  }

  private climate(born: number): Fact | null {
    const years = this.years();
    const climate = years?.climate;
    const fact = years && climateFact(years, born);
    if (!fact || !climate) {
      return null;
    }
    const { lead, data, offered } = climate;
    const base = { id: 'climate', label: lead.label } as const;
    if (fact === 'overlap') {
      return {
        ...base,
        lines: [offeredText(offered, data.years.from)],
        note: '',
        said: false,
        sources: [],
        lead: null,
      };
    }
    const { then } = fact;
    const { recent } = lead;
    const line = (when: string, span: SpanAverage) =>
      span.average === null
        ? `${when}: ${missingText(span)}`
        : `${when}: ${formatNumber(span.average, lead.decimals)} ${lead.text('perYear')}.`;
    const before = lead.stopsAtBreak ? lead.breakYear : null;
    return {
      ...base,
      lines: [
        line(thenText(data.ages, then), then),
        line(recentText(recent, spanLength(data.ages), before), recent),
      ],
      note: lead.text('what'),
      said: then.average !== null && recent.average !== null,
      sources: this.sources({
        datasetId: lead.ref.datasetId,
        periods: [then.from, then.to, recent.from, recent.to].map(String),
      }),
      lead: this.leadTo('childhood', { [CHILDHOOD_PARAM]: born }),
    };
  }

  private leadTo(id: PlaceViewId, picked: Params): Lead | null {
    const view = this.placeViews.of(this.file()).find((v) => v.id === id);
    return view
      ? { text: view.title, query: { tab: view.tab, ...picked }, fragment: view.anchor }
      : null;
  }

  private sources(used: Used): readonly SourceInfo[] {
    const all = sourcesUsed([used], this.catalog.datasets(), (ids) => this.catalog.sources(ids));
    return this.catalog.sources(all.map((s) => s.sourceId));
  }

  /** A whole year shows its facts at once: a phone's number pad has no Enter. */
  protected typed(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    const born = birthYearOf(text, this.offered());
    if (born !== null) {
      this.wrong.set(null);
      this.show(born);
    }
  }

  /** The reader left the field or pressed Enter: what is no year on offer takes the facts away. */
  protected left(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    if (birthYearOf(text, this.offered()) === null) {
      this.wrong.set(text || null);
      this.show(null);
    }
  }

  private show(born: number | null): void {
    void this.router.navigate([], {
      queryParams: { [YEARS_PARAM]: born },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
