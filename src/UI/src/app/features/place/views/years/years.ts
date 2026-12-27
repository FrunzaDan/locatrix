import { KeyEvent } from '../../../../core/config/country-content.constants';
import { WrittenView } from '../../../../core/stores/country-content';
import { DatasetInfo } from '../../../../interfaces/catalog';
import { PlaceArtifact } from '../../../../interfaces/place';
import { seriesOf } from '../../overview/here/here-items';
import { registeredPeople, RegisteredPeople } from '../../sheet/one-page';
import {
  averageOf,
  birthYears,
  Childhood,
  childhoodOf,
  childhoodYears,
  ClimateFigure,
  leadFigure,
  SpanAverage,
  YearSpan,
} from '../childhood/childhood';
import {
  ageFigures,
  AgeFigures,
  comparison,
  Generation,
  GenerationComparison,
  generations,
  Jump,
} from '../generations/generations';

/**
 * "Your years here" (ADR-0138), as plain data: what the views `generations`, `childhood` and `one-page` can say about a
 * place for one birth year. Every rule is theirs; this file only picks the part that belongs to the year.
 */

/** The address's name for the birth year; it is stored nowhere else. */
export const YEARS_PARAM = 'years';

/** The most key events named. */
export const EVENTS_SHOWN = 4;

/** What the card reads of a place: its own file, the catalog's datasets and the country's written views. */
export interface YearsSource {
  readonly file: Pick<PlaceArtifact, 'datasets'>;
  readonly datasets: readonly DatasetInfo[];
  readonly generations: WrittenView | undefined;
  readonly childhood: WrittenView | undefined;
  readonly onePage: WrittenView | undefined;
}

/** Everything about the place that does not depend on the birth year. */
export interface PlaceYears {
  readonly ages: AgeFigures | null;
  readonly generations: readonly Generation[];
  readonly climate: {
    readonly data: Childhood;
    readonly lead: ClimateFigure;
    /** The birth years the childhood view offers. */
    readonly offered: YearSpan;
  } | null;
  readonly people: RegisteredPeople | null;
  /** Every year with a count of registered people, those before a split or a break too. */
  readonly peopleYears: readonly number[];
  /** The birth years the field takes: those of either view; null where the place has neither. */
  readonly offered: YearSpan | null;
}

export function placeYears(source: YearsSource): PlaceYears {
  const { file, datasets, onePage } = source;
  const ages = source.generations ? ageFigures(source.generations, file, datasets) : null;
  const followed = ages ? generations(ages) : [];
  const data = childhoodOf(source.childhood, file, datasets);
  const lead = data && leadFigure(data.figures);
  const span = data && lead && birthYears(data, lead);
  const climate = data && lead && span ? { data, lead, offered: span } : null;
  const ref = onePage?.figures.find((f) => f.group === 'people')?.refs[0];
  const starts = [...followed.map((g) => g.bornFrom), ...(climate ? [climate.offered.from] : [])];
  const ends = [...followed.map((g) => g.bornTo), ...(climate ? [climate.offered.to] : [])];
  return {
    ages,
    generations: followed,
    climate,
    people: onePage ? registeredPeople(onePage, source.generations, file, datasets) : null,
    peopleYears: ((ref && seriesOf(ref, file, datasets)?.readings) ?? [])
      .filter((r) => /^\d{4}$/.test(r.period))
      .map((r) => Number(r.period)),
    offered: starts.length > 0 ? { from: Math.min(...starts), to: Math.max(...ends) } : null,
  };
}

/** The birth year an address or the field names, when it is one of those offered; null otherwise. */
export function birthYearOf(
  asked: string | null | undefined,
  offered: YearSpan | null,
): number | null {
  const year = /^\d{4}$/.test(asked ?? '') ? Number(asked) : NaN;
  return offered && year >= offered.from && year <= offered.to ? year : null;
}

export interface GenerationFact {
  readonly generation: Generation;
  readonly compared: GenerationComparison;
}

/** The five-year generation the birth year is in; null when it cannot be followed here. */
export function generationFact(place: PlaceYears, born: number): GenerationFact | null {
  const generation = place.generations.find((g) => g.bornFrom <= born && born <= g.bornTo);
  return generation ? { generation, compared: comparison(generation) } : null;
}

/**
 * The people registered here from the first published year on or after the birth. `split`: that year describes a larger
 * area than today's, so nothing is compared. Null when a break of the series lies between, or no later year is published.
 */
export type PeopleFact = { readonly people: RegisteredPeople } | { readonly split: Jump } | null;

export function peopleFact({ people, peopleYears }: PlaceYears, born: number): PeopleFact {
  const first = peopleYears.find((y) => y >= born);
  if (!people || first === undefined) {
    return null;
  }
  const years = people.years.filter((y) => y.year >= born);
  if (years[0]?.year !== first) {
    return people.cut ? { split: people.cut } : null;
  }
  if (!people.now || people.now.year === first) {
    return null;
  }
  const { rise } = people;
  return {
    people: { ...people, years, rise: rise && rise.fromYear >= first ? rise : null },
  };
}

export interface ClimateFact {
  readonly lead: ClimateFigure;
  readonly ages: YearSpan;
  readonly then: SpanAverage;
}

/** The childhood years beside the recent ones; `overlap`: the view does not offer the birth year, and says why. */
export function climateFact({ climate }: PlaceYears, born: number): ClimateFact | 'overlap' | null {
  if (!climate) {
    return null;
  }
  const { data, lead, offered } = climate;
  return born < offered.from || born > offered.to
    ? 'overlap'
    : { lead, ages: data.ages, then: averageOf(lead.values, childhoodYears(born, data.ages)) };
}

export interface LivedEvent {
  readonly event: KeyEvent;
  /** The age reached in the year of the event: with a birth year only, the age on the day is not known. */
  readonly turned: number;
}

/**
 * The country's key events after the year of birth, oldest first. Of more than {@link EVENTS_SHOWN}, the first, the last
 * and some evenly between them: the content does not say which matter more, so nothing here does.
 */
export function livedEvents(events: readonly KeyEvent[], born: number): LivedEvent[] {
  const lived = events
    .map((event) => ({ event, turned: Number(event.date.slice(0, 4)) - born }))
    .filter((e) => e.turned > 0);
  return lived.length <= EVENTS_SHOWN
    ? lived
    : Array.from(
        { length: EVENTS_SHOWN },
        (_, i) => lived[Math.round((i * (lived.length - 1)) / (EVENTS_SHOWN - 1))],
      );
}
