import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { WrittenFigure } from '../../../core/stores/country-content';
import { DatasetInfo, IndicatorDefinition, IndicatorRef } from '../../../interfaces/catalog';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { isJudged, ValueFlag } from '../../../shared/analytics/flags';
import {
  countOfText,
  countsBehind,
  pooledCounts,
  pooledText,
} from '../../../shared/analytics/small-groups';
import { cutText, riseText } from '../views/generations/generation-texts';
import { AgeFigures, ageFigures, largestRise, totalAt } from '../views/generations/generations';
import {
  againstText,
  brokenText,
  differenceText,
  leftOutText,
  lowestText,
  movesText,
  noPeersText,
  noValueText,
  olderYearText,
  pairText,
  peopleNowText,
  peopleText,
  rangeText,
  rankText,
  smallCountText,
  smallText,
  threeYearsText,
  tiedText,
  twoYearsText,
  valueText,
  yearsText,
} from './claim-texts';
import {
  Claim,
  ClaimValue,
  isBroken,
  isSmall,
  Peers,
  rangeOf,
  rankOf,
  together,
  valuesOf,
  Verdict,
  verdictOf,
  yearsBefore,
} from './claims';

/** What a claim's answer reads. */
export interface ClaimContext {
  readonly place: Pick<GeoEntity, 'id'>;
  readonly file: PlaceArtifact;
  readonly datasets: readonly DatasetInfo[];
  /** The country's name, beside a share of the country. */
  readonly country: string;
  /** What the place is ranked among, in words: "the municipalities of the county". */
  readonly among: string;
  /** The other places' values, for a rank; null until they are read. */
  readonly peers: Peers | null;
  readonly name: (id: string) => string;
  /** What the second count behind a share counts ("candidates"). */
  readonly countUnit: (indicator: IndicatorDefinition) => string;
}

/** One figure in the answer's table. */
export interface ClaimRow {
  readonly label: string;
  readonly period: string;
  readonly value: string;
  readonly flag: ValueFlag | null;
  readonly ref: IndicatorRef;
}

export interface ClaimAnswer {
  /** Null for a claim that is not exact, or figures that cannot be compared: they are only stated. */
  readonly lead: Verdict | 'none' | null;
  readonly sentences: readonly string[];
  readonly notes: readonly string[];
  readonly rows: readonly ClaimRow[];
}

/** A figure as an answer reads it: its values here, its words and how its values are written. */
interface Read {
  readonly figure: WrittenFigure;
  readonly indicator: IndicatorDefinition;
  readonly dataset: DatasetInfo;
  readonly values: readonly ClaimValue[];
  readonly label: string;
}

const ENDS: ReadonlySet<Claim['op']> = new Set(['lowest', 'lowest-named', 'low']);

/** The answer to a claim about the place, from its own file and, for a rank, the other places' values. */
export function claimAnswer(claim: Claim, context: ClaimContext): ClaimAnswer {
  const main = read(claim.figure, context);
  const companions = claim.companions.flatMap((f) => read(f, context) ?? []);
  if (claim.op === 'none') {
    const nearest = [...(main ? [main] : []), ...companions].filter((r) => r.values.length > 0);
    return {
      lead: 'none',
      sentences: nearest.map((r) => stated(r, last(r))),
      notes: nearest.flatMap((r) => (last(r).value < 0 && r.figure.text('negative')) || []),
      rows: nearest.map((r) => row(r, last(r))),
    };
  }
  if (!main || main.values.length === 0) {
    return { lead: 'none', sentences: [noValueText()], notes: [], rows: [] };
  }
  switch (claim.op) {
    case 'halved':
    case 'growing':
      return people(claim, main, context);
    case 'more':
      return more(claim, main, context);
    case 'fewer':
      return fewer(claim, main);
    case 'below':
      return below(main, companions[0]);
    case 'moves':
      return moves(claim, main, companions);
    case 'zero':
      return latestTwo([main, ...companions]);
    case 'change':
      return change(claim, [main, ...companions]);
    case 'country':
      return country(main, context);
    default:
      return ranked(claim, main, context);
  }
}

function read(figure: WrittenFigure, { file, datasets }: ClaimContext): Read | null {
  const ref = figure.refs[0];
  const dataset = datasets.find((d) => d.id === ref.datasetId);
  const indicator = dataset?.indicators.find((i) => i.id === ref.indicatorId);
  return dataset && indicator
    ? {
        figure,
        dataset,
        indicator,
        values: valuesOf(figure, file, datasets),
        label: figure.label ?? indicator.name,
      }
    : null;
}

/** The last value of a figure that has one. */
function last(r: Read): ClaimValue {
  return r.values[r.values.length - 1];
}

function written({ indicator }: Read, value: number): string {
  return formatValue(value, indicator.unit, indicator.decimals);
}

/** A count of people under a label that says what they are ("Births: 24"); any other value with its unit. */
function brief(r: Read, value: number): string {
  return r.indicator.unit === 'persons' ? formatNumber(value) : written(r, value);
}

function stated(r: Read, v: ClaimValue): string {
  return valueText(r.label, v.period, brief(r, v.value));
}

function row(r: Read, v: ClaimValue, label = r.label): ClaimRow {
  return {
    label,
    period: formatPeriod(v.period),
    value: brief(r, v.value),
    flag: v.flag,
    ref: r.figure.refs[0],
  };
}

/** Halved, or growing: the people registered now against the first comparable year (and ten years ago). */
function people(claim: Claim, main: Read, { file, datasets }: ClaimContext): ClaimAnswer {
  const ages = registered(claim.figure, file, datasets);
  const now = ages.years.at(-1);
  if (now === undefined) {
    return { lead: 'none', sentences: [noValueText()], notes: [], rows: [] };
  }
  const count = (year: number) => totalAt(ages.bands, year);
  const nearer = now - (claim.figure.number ?? 0);
  const years = [...new Set([ages.years[0], ...(claim.op === 'growing' ? [nearer] : [])])].filter(
    (y) => y < now && ages.years.includes(y),
  );
  const rise = largestRise(ages);
  const held = years.map((y) =>
    claim.op === 'growing' ? count(now) > count(y) : count(now) * 2 <= count(y),
  );
  const rows = [...years, now].map((y) => row(main, valueAt(main, String(y))));
  const [first] = years;
  const sentences =
    claim.op === 'halved' && first !== undefined
      ? [
          peopleText(String(first), count(first), String(now), count(now)),
          differenceText(count(first), count(now)),
        ]
      : [
          peopleNowText(String(now), count(now)),
          ...years.map((y) => againstText(String(y), count(y), count(now))),
        ];
  return {
    // The earlier years may be of a larger area, or many people registered at once: only the figures then.
    lead: ages.cut || rise ? null : verdictOf(held),
    sentences,
    notes: [...(ages.cut ? [cutText(ages.cut)] : []), ...(rise ? [riseText(rise)] : [])],
    rows,
  };
}

/** The people registered as one open age group, so a split of the place is found as "Your generation here" finds it. */
function registered(
  figure: WrittenFigure,
  file: PlaceArtifact,
  datasets: readonly DatasetInfo[],
): AgeFigures {
  const everyone: WrittenFigure = { ...figure, group: 'age', from: 0 };
  return ageFigures({ figures: [everyone], text: () => '' }, file, datasets);
}

function valueAt({ values }: Read, period: string): ClaimValue {
  return values.find((v) => v.period === period) ?? values[values.length - 1];
}

/** One count above another, in one source and then in a second one. */
function more(claim: Claim, main: Read, context: ClaimContext): ClaimAnswer {
  const [other, ...second] = claim.companions.map((f) => read(f, context));
  const words = [main.label, other?.label ?? ''];
  const pairs = [
    [main, other],
    [second[0], second[1]],
  ].flatMap(([a, b]) => {
    const at = a?.values.filter((v) => b?.values.some((w) => w.period === v.period)).at(-1);
    return a && b && at ? [{ a, b, of: at, than: valueAt(b, at.period) }] : [];
  });
  if (pairs.length === 0) {
    return { lead: 'none', sentences: [noValueText()], notes: [], rows: [] };
  }
  const small = pairs.some(({ of, than }) => isSmall(of.value, than.value));
  // The second source may have no value here: said, since the page speaks of two.
  const missing = pairs.length < 2 ? claim.companions[1]?.text('missing') : null;
  return {
    lead: small ? null : verdictOf(pairs.map(({ of, than }) => of.value > than.value)),
    sentences: pairs.map(({ a, of, than }) =>
      pairText(
        a.figure.text('where'),
        formatPeriod(of.period),
        { value: of.value, label: words[0] },
        { value: than.value, label: words[1] },
      ),
    ),
    notes: [...(small ? [smallCountText()] : []), ...(missing ? [missing] : [])],
    rows: pairs.flatMap(({ a, b, of, than }) => [
      row(a, of, `${a.figure.text('where')}, ${words[0]}`),
      row(b, than, `${a.figure.text('where')}, ${words[1]}`),
    ]),
  };
}

/** Fewer than `number` years ago: one year against one, and three years together against three. */
function fewer(claim: Claim, main: Read): ClaimAnswer {
  const back = claim.figure.number ?? 0;
  const now = last(main);
  const then = yearsBefore(main.values, back);
  if (!then) {
    return onlyNow(main, String(Number(now.period) - back));
  }
  const year = Number(now.period);
  const before = together(main.values, year - back, year - back + 2);
  const after = together(main.values, year - 2, year);
  const small = isSmall(then.value, now.value);
  const held = [now.value < then.value, ...(before && after ? [after.value < before.value] : [])];
  return {
    lead: small ? null : verdictOf(held),
    sentences: [
      twoYears(main, then, now),
      ...(before && after ? [threeYearsText(before, after)] : []),
    ],
    notes: small ? [smallCountText()] : [],
    rows: [row(main, then), row(main, now)],
  };
}

function twoYears(r: Read, then: ClaimValue, now: ClaimValue): string {
  return twoYearsText(
    r.label,
    formatPeriod(then.period),
    brief(r, then.value),
    formatPeriod(now.period),
    brief(r, now.value),
  );
}

/** The latest value alone, when no earlier year can be put beside it. */
function onlyNow(r: Read, from: string): ClaimAnswer {
  const now = last(r);
  return {
    lead: null,
    sentences: [stated(r, now)],
    notes: isBroken(r.values, from, now.period) ? [brokenText()] : [],
    rows: [row(r, now)],
  };
}

/** Two sources of the same year, and the second one's latest value. */
function below(main: Read, other: Read | undefined): ClaimAnswer {
  const now = last(main);
  const same = other?.values.find((v) => v.period === now.period);
  if (!other || !same) {
    return onlyNow(main, now.period);
  }
  const latest = last(other);
  const later = latest.period > same.period ? [latest] : [];
  const small = isSmall(now.value, same.value);
  return {
    lead: small ? null : verdictOf([now.value < same.value]),
    sentences: [
      stated(main, now),
      stated(other, same),
      differenceText(same.value, now.value),
      ...later.map((v) => stated(other, v)),
    ],
    notes: [],
    rows: [row(main, now), row(other, same), ...later.map((v) => row(other, v))],
  };
}

/** Departures beside arrivals, in the last year and over `number` years; what else is published goes in the table. */
function moves(claim: Claim, main: Read, [arrivals, ...others]: readonly Read[]): ClaimAnswer {
  const now = last(main);
  const came = arrivals?.values.find((v) => v.period === now.period);
  if (!arrivals || !came) {
    return onlyNow(main, now.period);
  }
  const year = Number(now.period);
  const from = year - (claim.figure.number ?? 1) + 1;
  const gone = together(main.values, from, year);
  const arrived = together(arrivals.values, from, year);
  return {
    lead: null,
    sentences: [
      movesText(now.period, came.value, now.value),
      ...(gone && arrived && from < year
        ? [movesText(yearsText(gone), arrived.value, gone.value)]
        : []),
    ],
    notes: [],
    rows: [
      row(arrivals, came),
      row(main, now),
      ...others.flatMap((r) =>
        r.values.filter((v) => v.period === now.period).map((v) => row(r, v)),
      ),
    ],
  };
}

/** Each figure in its last two years: a 0 beside the year before. */
function latestTwo(all: readonly Read[]): ClaimAnswer {
  const known = all.filter((r) => r.values.length > 0);
  return {
    lead: null,
    sentences: known.map((r) => {
      const before = yearsBefore(r.values, 1);
      return before ? twoYears(r, before, last(r)) : stated(r, last(r));
    }),
    notes: [],
    rows: known.flatMap((r) =>
      [yearsBefore(r.values, 1), last(r)].flatMap((v) => (v ? [row(r, v)] : [])),
    ),
  };
}

/** Each figure now and `number` years ago. */
function change(claim: Claim, all: readonly Read[]): ClaimAnswer {
  const parts = all.flatMap((r) => {
    if (r.values.length === 0) {
      return [];
    }
    const then = yearsBefore(r.values, claim.figure.number ?? 0);
    return [
      {
        sentence: then ? twoYears(r, then, last(r)) : stated(r, last(r)),
        rows: [...(then ? [then] : []), last(r)].map((v) => row(r, v)),
      },
    ];
  });
  return {
    lead: null,
    sentences: parts.map((p) => p.sentence),
    notes: [],
    rows: parts.flatMap((p) => p.rows),
  };
}

/** The place's latest share with the counts behind it, and what a small group or an older year needs said. */
function share(main: Read, { file, countUnit }: ClaimContext) {
  const now = last(main);
  const { indicator } = main;
  const counts = countsBehind(file, indicator, now.period);
  const unit = countUnit(indicator);
  const text = written(main, now.value);
  const pooled = now.flag?.smallGroup ? pooledCounts(file, indicator, now.period) : null;
  const published = main.dataset.periods.at(-1);
  return {
    now,
    sentence: valueText(
      main.label,
      now.period,
      counts ? `${text} (${countOfText(counts, unit)})` : text,
    ),
    notes: [
      ...(now.flag?.smallGroup ? [smallText()] : []),
      ...(pooled ? [`${pooledText(pooled, unit, indicator)}.`] : []),
      ...(published && now.period < published ? [olderYearText(formatPeriod(now.period))] : []),
    ],
  };
}

/** The place's share beside the country's of the same year. */
function country(main: Read, context: ClaimContext): ClaimAnswer {
  const { now, sentence, notes } = share(main, context);
  const latest = context.file.datasets
    .find((d) => d.id === main.dataset.id)
    ?.indicators.find((i) => i.id === main.indicator.id)?.latest;
  const whole = latest?.period === now.period ? latest.countryValue : undefined;
  if (typeof whole !== 'number') {
    return { lead: null, sentences: [sentence], notes, rows: [row(main, now)] };
  }
  return {
    lead: isJudged(now.flag) ? verdictOf([now.value < whole]) : null,
    sentences: [sentence, valueText(context.country, now.period, written(main, whole))],
    notes,
    rows: [
      row(main, now),
      row(
        main,
        { period: now.period, value: whole, flag: null },
        `${main.label}, ${context.country}`,
      ),
    ],
  };
}

/** The place's rank among the places with the same parent, and how far their values go. */
function ranked(claim: Claim, main: Read, context: ClaimContext): ClaimAnswer {
  const { now, sentence, notes } = share(main, context);
  const rows = [row(main, now)];
  const { peers } = context;
  if (!peers) {
    return { lead: null, sentences: [sentence], notes, rows };
  }
  const from = ENDS.has(claim.op) ? 'low' : 'high';
  const rank = rankOf(peers, context.place.id, from);
  const range = rangeOf(peers);
  const leftOut = peers.total - peers.values.size;
  const named = claim.op === 'lowest-named' && range && rank && rank.place > 1;
  return {
    lead: rank && claim.op !== 'low' ? verdictOf([rank.place === 1]) : null,
    sentences: [
      sentence,
      ...(rank ? [rankText(rank, context.among, from)] : []),
      ...(rank && rank.tied > 0 ? [tiedText(rank.tied)] : []),
      ...(range
        ? [rangeText(formatNumber(range.low, main.indicator.decimals), written(main, range.high))]
        : []),
      ...(named
        ? [lowestText(range.lowest.map(context.name).sort().join(', '), written(main, range.low))]
        : []),
    ],
    notes: [
      ...notes,
      ...(peers.total < 2 ? [noPeersText()] : []),
      ...(range && leftOut > 0 ? [leftOutText(leftOut)] : []),
    ],
    rows,
  };
}
