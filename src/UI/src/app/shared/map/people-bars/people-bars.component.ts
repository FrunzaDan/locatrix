import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { rangeStart, rangeText } from '../../../core/i18n/range-text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { DatasetInfo, IndicatorDefinition } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { upperFirst } from '../../analytics/coverage-gaps';
import { ObservationStore } from '../../analytics/observation-store.service';
import type { ViewedValues } from '../../analytics/value-view';
import { yearOf } from '../../../core/data/observation-parts';
import { ColorScale } from '../../colour/color-scale';
import { SourceChipComponent } from '../../ui/source-chip/source-chip.component';
import {
  ColourRow,
  ColourShares,
  colourShares,
  countedPopulation,
  CountedPopulation,
  countFlags,
  FlagCount,
  PopulationCandidate,
  populationCandidates,
  SAME_SHARE,
  shareText,
  signedFormat,
  widestDifference,
} from './people-bars';

/** What is asked of the population: kept while a play runs, so its frames load nothing more. */
interface PopulationRequest {
  readonly level: GeoLevel;
  readonly period: string;
  readonly candidates: readonly PopulationCandidate[];
  readonly placeIds: ReadonlySet<string>;
}

/** The last figures drawn: they stay while the next period loads. */
interface Drawn {
  readonly shares: ColourShares;
  readonly population: CountedPopulation;
  readonly period: string;
  readonly places: string;
  readonly format: (value: number) => string;
  /** The first period of a change or a difference; null for a map of values. */
  readonly from: string | null;
  readonly gapLabel: string | null;
  readonly flags: readonly FlagCount[];
}

interface RowView extends ColourRow {
  readonly key: string;
  readonly ink: string;
  readonly label: string;
  readonly placesText: string;
  readonly peopleText: string;
}

let nextId = 0;

/**
 * Under the legend of a map of one indicator: two bars in the map's colours, the share of places and the share of
 * people in each colour, one sentence with the colour where they differ most, and on request the figures as a table.
 * People come from the catalog's population of the year nearest to the map's (ADR-0057), loaded by this component, so
 * a page creates it only when it is on screen. Not for a map of two indicators.
 */
@Component({
  selector: 'lx-people-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, SourceChipComponent],
  templateUrl: './people-bars.component.html',
  styleUrl: './people-bars.component.scss',
})
export class PeopleBarsComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly theme = inject(COLOR_THEME);

  readonly scale = input.required<ColorScale>();
  /** The values the map shows; null while they load. */
  readonly viewed = input.required<ViewedValues | null>();
  readonly option = input.required<{
    readonly dataset: DatasetInfo;
    readonly indicator: IndicatorDefinition;
  } | null>();
  readonly level = input.required<GeoLevel | null>();
  readonly period = input.required<string | undefined>();
  /** Every place of the level, with a value or not. */
  readonly placeIds = input.required<ReadonlySet<string>>();
  /** The level's plural in a sentence ("counties"). */
  readonly places = input.required<string>();
  readonly format = input.required<(value: number) => string>();
  /** A play runs: the population stays the one it started with. */
  readonly playing = input(false);

  protected readonly tableId = `lx-people-bars-${nextId++}`;
  protected readonly open = signal(false);

  private readonly nearest = computed<PopulationRequest | undefined>(() => {
    const level = this.level();
    const period = this.period();
    const placeIds = this.placeIds();
    return level && period && placeIds.size > 0
      ? {
          level,
          period,
          placeIds,
          candidates: populationCandidates(
            this.catalog.datasets(),
            this.geography.countryCode,
            level,
            period,
            this.option(),
          ),
        }
      : undefined;
  });
  private readonly request = linkedSignal<
    { readonly nearest: PopulationRequest | undefined; readonly playing: boolean },
    PopulationRequest | undefined
  >({
    source: () => ({ nearest: this.nearest(), playing: this.playing() }),
    computation: ({ nearest, playing }, previous) => {
      const held = previous?.value;
      return held &&
        nearest &&
        held.level === nearest.level &&
        (playing || sameRequest(held, nearest))
        ? held
        : nearest;
    },
  });
  protected readonly population = rxResource({
    params: () => this.request(),
    stream: ({ params }) =>
      countedPopulation(
        this.observations,
        params.candidates,
        params.level,
        params.placeIds,
        params.period,
      ),
  });

  /** The figures of the map as it is now; undefined while something loads, null when there is nothing to draw. */
  private readonly current = computed<Drawn | null | undefined>(() => {
    const viewed = this.viewed();
    const period = this.period();
    const population = valueOf(this.population);
    if (!viewed || !period || population === undefined) {
      return undefined;
    }
    const scale = this.scale();
    if (!population || scale.classes.length === 0) {
      return null;
    }
    const values = viewed.values();
    const { view } = viewed;
    const from = view.kind === 'change' || view.kind === 'difference' ? view.from : null;
    return {
      shares: colourShares(scale, values, population.values, this.placeIds()),
      population,
      period,
      places: this.places(),
      format: from === null ? this.format() : signedFormat(this.format()),
      from,
      gapLabel: scale.gap ? upperFirst(scale.gap.label) : null,
      flags: countFlags(values.keys(), (id) => viewed.flag(id)),
    };
  });
  protected readonly drawn = linkedSignal<Drawn | null | undefined, Drawn | null | undefined>({
    source: this.current,
    computation: (now, previous) => (now === undefined ? previous?.value : now),
  });
  protected readonly waiting = computed(() => this.current() === undefined);

  protected readonly rows = computed<readonly RowView[]>(() => {
    const drawn = this.drawn();
    const theme = this.theme();
    return drawn
      ? drawn.shares.rows.map((r) => ({
          ...r,
          key: r.entry,
          ink: themedColor(r.color, theme),
          label: labelOf(r, drawn),
          placesText: shareText(r.placeShare),
          peopleText: shareText(r.peopleShare),
        }))
      : [];
  });

  protected readonly placesTitle = computed(() => upperFirst(this.drawn()?.places ?? ''));
  /** "Residents, 2021" or "People registered, 2025": whom the source counts, and when. */
  protected readonly peopleTitle = computed(() => {
    const population = this.drawn()?.population;
    if (!population) {
      return '';
    }
    const year = formatPeriod(population.period);
    return this.registered()
      ? $localize`:Name of the bar and the column of people counted by their official address (domicile), with the year@@peopleBars.bars.registered:People registered, ${year}:year:`
      : $localize`:Name of the bar and the column of people who usually live in the places, with the year@@peopleBars.bars.residents:Residents, ${year}:year:`;
  });
  protected readonly registered = computed(
    () => this.drawn()?.population.concept === 'population.domicile',
  );

  /** What the two bars show, in one sentence. */
  protected readonly summary = computed(() => {
    const drawn = this.drawn();
    if (!drawn) {
      return '';
    }
    const widest = widestDifference(drawn.shares);
    if (!widest) {
      return $localize`:Under two bars (places and people in each colour of a map) that hardly differ@@peopleBars.summary.same:The two bars are almost the same: no colour differs by 1 percentage point or more.`;
    }
    if (drawn.from !== null && widest.extent) {
      return this.changeSummary(widest, widest.extent, drawn.from, drawn);
    }
    const label = labelOf(widest, drawn);
    const value = widest.range?.label
      ? $localize`:A category inside a sentence, in the language's quotation marks@@peopleBars.summary.category:“${label}:category:”`
      : label;
    const share = shareText(widest.placeShare);
    const people = shareText(widest.peopleShare);
    const places = drawn.places;
    return this.registered()
      ? $localize`:The colour of a map where the share of places and of people differ most; PLACES is a plural such as counties, VALUE a value, a range or a category@@peopleBars.summary.registered:In ${share}:share: of ${places}:places: the value is ${value}:value:; ${people}:people: of the people are registered there.`
      : $localize`:The colour of a map where the share of places and of people differ most; PLACES is a plural such as counties, VALUE a value, a range or a category@@peopleBars.summary.residents:In ${share}:share: of ${places}:places: the value is ${value}:value:; ${people}:people: of the residents live there.`;
  });
  /** The same sentence for a map of changes: a change is between two values, it is not "the value". */
  private changeSummary(
    row: ColourRow,
    extent: readonly [low: number, high: number],
    first: string,
    drawn: Drawn,
  ): string {
    const [low, high] = extent.map(drawn.format);
    const change =
      low === high
        ? low
        : $localize`:The lowest and highest change of some places, after "the change is"; both have their sign, the second its unit@@peopleBars.summary.between:between ${rangeStart(low, high)}:low: and ${high}:high:`;
    const share = shareText(row.placeShare);
    const people = shareText(row.peopleShare);
    const places = drawn.places;
    const from = formatPeriod(first);
    const to = formatPeriod(drawn.period);
    return this.registered()
      ? $localize`:The colour of a map of changes where the share of places and of people differ most; PLACES is a plural such as counties, FROM and TO periods, CHANGE is "+2.0 days" or "between −3.0 and −1.0 days"@@peopleBars.summary.changeRegistered:In ${share}:share: of ${places}:places: the change from ${from}:from: to ${to}:to: is ${change}:change:; ${people}:people: of the people are registered there.`
      : $localize`:The colour of a map of changes where the share of places and of people differ most; PLACES is a plural such as counties, FROM and TO periods, CHANGE is "+2.0 days" or "between −3.0 and −1.0 days"@@peopleBars.summary.changeResidents:In ${share}:share: of ${places}:places: the change from ${from}:from: to ${to}:to: is ${change}:change:; ${people}:people: of the residents live there.`;
  }

  /** The places whose value is no measurement ("none mapped"), often the largest group: hatched, in no colour. */
  protected readonly gap = computed(() => {
    const drawn = this.drawn();
    const row = drawn?.shares.rows.find((r) => r.entry === 'gap');
    if (!drawn?.gapLabel || !row || Math.max(row.placeShare, row.peopleShare) < SAME_SHARE) {
      return null;
    }
    const share = shareText(row.placeShare);
    const people = shareText(row.peopleShare);
    return $localize`:The places of a map whose value is not a measurement; LABEL says why, e.g. None mapped, PLACES is a plural such as counties@@peopleBars.summary.gap:${drawn.gapLabel}:label:: ${share}:share: of ${drawn.places}:places:, with ${people}:people: of the people.`;
  });
  /** The places without a value, when at least 1 % of the people are in them. */
  protected readonly noData = computed(() => {
    const drawn = this.drawn();
    const row = drawn?.shares.rows.find((r) => r.entry === 'noData');
    if (!drawn || !row || row.peopleShare < 0.01) {
      return null;
    }
    const share = shareText(row.placeShare);
    const people = shareText(row.peopleShare);
    return $localize`:The places of a map without a value; PLACES is a plural such as counties@@peopleBars.summary.noData:No data in ${share}:share: of ${drawn.places}:places:, with ${people}:people: of the people.`;
  });
  /** The people are of another year than the map. */
  protected readonly otherYear = computed(() => {
    const drawn = this.drawn();
    if (!drawn || yearOf(drawn.population.period) === yearOf(drawn.period)) {
      return null;
    }
    const year = formatPeriod(drawn.population.period);
    return this.playing()
      ? $localize`:While the periods of a map play@@peopleBars.note.playing:While the periods play, the people stay those of ${year}:year:.`
      : $localize`:When the map shows a year without a population figure@@peopleBars.note.otherYear:The map shows ${formatPeriod(drawn.period)}:period:. The nearest population figures are from ${year}:year:.`;
  });
  /** The source's flags on the population, always said. */
  protected readonly populationFlags = computed(() => flagsText(this.drawn()?.population.flags));
  protected readonly valueFlags = computed(() => flagsText(this.drawn()?.flags));
  protected readonly uncounted = computed(() => {
    const n = this.drawn()?.shares.uncounted ?? 0;
    return n > 0 ? formatNumber(n) : null;
  });
  protected readonly sources = computed(() =>
    this.catalog.sources(this.drawn()?.population.source.dataset.sourceIds ?? []),
  );

  protected readonly number = (value: number): string => formatNumber(value);
}

/** The same population would be counted: nothing to load again. */
function sameRequest(a: PopulationRequest, b: PopulationRequest): boolean {
  const key = (r: PopulationRequest) =>
    [
      r.level,
      yearOf(r.period),
      r.placeIds.size,
      ...r.candidates.map(
        (c) => `${c.source.dataset.id}/${c.source.indicator.id}/${c.source.dataset.version}`,
      ),
    ].join('|');
  return key(a) === key(b);
}

/** A category's name, the lowest and highest value of the colour's places, or why they have no colour of a value. */
function labelOf(row: ColourRow, drawn: Drawn): string {
  if (row.range?.label !== undefined) {
    return row.range.label;
  }
  if (row.extent) {
    const [low, high] = row.extent.map(drawn.format);
    return rangeText(low, high);
  }
  return row.entry === 'gap' && drawn.gapLabel
    ? drawn.gapLabel
    : $localize`:The places of a map without a value@@peopleBars.table.noData:No data`;
}

/** "provisional (42), estimated (3)"; null without flags. */
function flagsText(flags: readonly FlagCount[] | undefined): string | null {
  return flags?.length
    ? flags.map((f) => `${f.label} (${formatNumber(f.count)})`).join(', ')
    : null;
}
