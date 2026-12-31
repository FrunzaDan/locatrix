import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { rangeText } from '../../../core/i18n/range-text';
import { listInWords } from '../../../core/i18n/text';
import { WrittenView } from '../../../core/stores/country-content';
import { DatasetInfo, IndicatorDefinition, IndicatorRef } from '../../../interfaces/catalog';
import { PeerSeries } from '../../../interfaces/peers';
import {
  MIN_PEERS_WITH_VALUE,
  outsidePeers,
  PeerStanding,
  peerStanding,
  PeerTrait,
} from '../../../shared/analytics/peers';

/**
 * The words and the drawing of "Similar places" (ADR-0147) as plain data. What the traits and measures are called and what they
 * count is the written view's; the numbers are the file's. Nothing here says better or worse.
 */

/** One figure of the file with its words and its published indicator. */
export interface PeerFigure extends PeerTrait {
  readonly series: PeerSeries;
  readonly ref: IndicatorRef;
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
  readonly label: string;
  /** What it counts, in a sentence or two. */
  readonly about: string;
  /** "2025", or "mean of 2023–2025". */
  readonly period: string;
  /** The view's own number for it: a check speaks up from here. */
  readonly number: number | null;
}

/** The file's figures with their words; one whose dataset the catalog lacks is left out. */
export function peerFigures(
  series: readonly PeerSeries[],
  view: WrittenView | undefined,
  datasets: readonly DatasetInfo[],
): PeerFigure[] {
  return series.flatMap((s): PeerFigure[] => {
    const dataset = datasets.find((d) => d.id === s.datasetId);
    const indicator = dataset?.indicators.find((i) => i.id === s.indicatorId);
    const words = view?.figures.find((f) => f.id === s.id);
    return dataset && indicator
      ? [
          {
            id: s.id,
            values: s.values,
            log: words?.op === 'log',
            series: s,
            ref: { datasetId: s.datasetId, indicatorId: s.indicatorId },
            dataset,
            indicator,
            label: words?.label ?? indicator.name,
            about: words?.text('about') ?? '',
            period: periodText(s),
            number: words?.number ?? null,
          },
        ]
      : [];
  });
}

function periodText({ period, fromPeriod }: PeerSeries): string {
  const to = formatPeriod(period);
  if (!fromPeriod || fromPeriod === period) {
    return to;
  }
  const from = formatPeriod(fromPeriod);
  return $localize`:Beside a figure that is the mean of several years; FROM and TO are the first and the last year@@similar.figure.mean:mean of ${from}:from:–${to}:to:`;
}

/** A figure's value of one place, with its unit; null when it has none. */
export function valueText(figure: PeerFigure, at: number): string | null {
  const value = figure.values[at] ?? null;
  return value === null ? null : withUnit(figure, value);
}

function withUnit({ indicator }: PeerFigure, value: number): string {
  return formatValue(value, indicator.unit, indicator.decimals);
}

/** The words of the checks that a place meets: its value is at or above the check's number. */
export function checkTexts(checks: readonly PeerFigure[], own: number): string[] {
  return checks.flatMap((c) => {
    const value = c.values[own];
    return c.about && c.number !== null && typeof value === 'number' && value >= c.number
      ? [`${c.label}: ${withUnit(c, value)} (${c.period}). ${c.about}`]
      : [];
  });
}

/** The kept traits on which the place is outside all the places like it, in words; none when it is within them on every one. */
export function outsideTexts(
  traits: readonly PeerFigure[],
  own: number,
  peers: readonly number[],
): string[] {
  const on = (side: 'above' | 'below') =>
    listInWords(
      traits
        .filter((t) => outsidePeers(t, own, peers) === side)
        .map(
          ({ label }) =>
            $localize`:The name of a trait in quotes, inside a sentence of the Similar places tab@@similar.outside.quoted:“${label}:label:”`,
        ),
    );
  const above = on('above');
  const below = on('below');
  return [
    ...(above
      ? [
          $localize`:On the Similar places tab, the traits on which the place has a higher value than every similar place; TRAITS is a list of their names in quotes@@similar.outside.above:On ${above}:traits:, this place is higher than all of them.`,
        ]
      : []),
    ...(below
      ? [
          $localize`:On the Similar places tab, the traits on which the place has a lower value than every similar place; TRAITS is a list of their names in quotes@@similar.outside.below:On ${below}:traits:, this place is lower than all of them.`,
        ]
      : []),
  ];
}

/** A measure as its row shows it. */
export interface MeasureRow {
  readonly figure: PeerFigure;
  readonly value: string | null;
  /** "Higher than 14 of 20", or why nothing is compared. */
  readonly position: string;
  /** The middle half of their values and the middle one; null when too few have a value. */
  readonly half: string | null;
  /** How many of them have no value; null when all have one. */
  readonly without: string | null;
  readonly strip: PeerStrip | null;
}

export function measureRow(figure: PeerFigure, own: number, peers: readonly number[]): MeasureRow {
  const standing = peerStanding(figure, own, peers);
  const text = (value: number) => withUnit(figure, value);
  const enough = standing.peers.length >= MIN_PEERS_WITH_VALUE;
  return {
    figure,
    value: standing.own === null ? null : text(standing.own),
    position: positionText(standing),
    half: enough ? halfText(standing, text) : null,
    without: enough && standing.without > 0 ? withoutText(standing.without, peers.length) : null,
    strip: enough
      ? peerStrip(standing, (value) => formatNumber(value, figure.indicator.decimals))
      : null,
  };
}

/** Where the place stands among the peers that have a value: counted, ties said, never better or worse. */
export function positionText({ above, same, peers, without }: PeerStanding): string {
  const all = formatNumber(peers.length);
  if (peers.length < MIN_PEERS_WITH_VALUE) {
    const listed = formatNumber(peers.length + without);
    return $localize`:Beside a measure on the Similar places tab, when too few similar places have a value, e.g. Too few to compare, 7 of 20 have a value@@similar.position.tooFew:Too few to compare: ${all}:count: of ${listed}:all: have a value.`;
  }
  if (above === null || same === null) {
    return $localize`:Beside a measure on the Similar places tab, when the page's own place has no value@@similar.position.noOwn:This place has no value to compare.`;
  }
  const lower = formatNumber(above);
  const equal = formatNumber(same);
  if (above === peers.length) {
    return $localize`:Where a place's value stands among the similar places; ALL is how many have a value, e.g. Higher than all 20@@similar.position.highest:Higher than all ${all}:all:`;
  }
  if (same === peers.length) {
    return $localize`:Where a place's value stands among the similar places; ALL is how many have a value, e.g. The same as all 20@@similar.position.sameAsAll:The same as all ${all}:all:`;
  }
  if (above === 0) {
    return same === 0
      ? $localize`:Where a place's value stands among the similar places; ALL is how many have a value, e.g. Lower than all 20@@similar.position.lowest:Lower than all ${all}:all:`
      : $localize`:Where a place's value stands among the similar places, none of which has a lower one, e.g. The same as 5 of 20, lower than the others@@similar.position.sameLowest:The same as ${equal}:same: of ${all}:all:, lower than the others`;
  }
  return same === 0
    ? $localize`:Where a place's value stands among the similar places, e.g. Higher than 14 of 20@@similar.position.higher:Higher than ${lower}:count: of ${all}:all:`
    : $localize`:Where a place's value stands among the similar places when some have the same one, e.g. Higher than 14 of 20, the same as 2@@similar.position.higherSame:Higher than ${lower}:count: of ${all}:all:, the same as ${equal}:same:`;
}

function halfText({ half, median }: PeerStanding, text: (value: number) => string): string {
  const range = rangeText(text(half!.from), text(half!.to));
  const middle = text(median!);
  return $localize`:Under a measure on the Similar places tab; RANGE holds the middle half of the similar places' values, e.g. 512 – 890 lei, MIDDLE is their median@@similar.measure.half:The middle half of them: ${range}:range:. The middle one: ${middle}:middle:.`;
}

function withoutText(count: number, all: number): string {
  const without = formatNumber(count);
  const of = formatNumber(all);
  return $localize`:Under a measure on the Similar places tab, how many of the similar places the source gives no value for, e.g. No value for 3 of 20@@similar.measure.without:No value for ${without}:count: of ${of}:all:.`;
}

/** Room at each end of the strip, in percent of its width, and how close two dots may be before one moves aside. */
const END_ROOM = 3;
const TOO_CLOSE = 2.6;
/** Pixels between two dots of one stack, and from the middle to the outermost dot. */
const STEP = 7;
export const STRIP_REACH = 16;

/** The peers' values on one line: percent across, pixels up or down from the middle. */
export interface PeerStrip {
  readonly dots: readonly { readonly x: number; readonly y: number }[];
  readonly own: number | null;
  readonly half: { readonly from: number; readonly width: number };
  readonly median: number;
  readonly min: string;
  readonly max: string;
}

/** The drawing of a measure; null when no peer has a value. Dots that would hide each other stand in a stack. */
export function peerStrip(
  { peers, own, half, median }: PeerStanding,
  text: (value: number) => string,
): PeerStrip | null {
  if (!half || median === null) {
    return null;
  }
  const all = own === null ? peers : [...peers, own];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const x = (value: number) =>
    max === min ? 50 : END_ROOM + ((value - min) / (max - min)) * (100 - 2 * END_ROOM);
  const stacks: number[][] = [];
  for (const at of peers.map(x)) {
    const stack = stacks.at(-1);
    if (stack && at - stack[0] < TOO_CLOSE) {
      stack.push(at);
    } else {
      stacks.push([at]);
    }
  }
  return {
    dots: stacks.flatMap((stack) => {
      const step = Math.min(STEP, (2 * STRIP_REACH) / Math.max(stack.length - 1, 1));
      return stack.map((at, i) => ({ x: at, y: (i - (stack.length - 1) / 2) * step }));
    }),
    own: own === null ? null : x(own),
    half: { from: x(half.from), width: x(half.to) - x(half.from) },
    median: x(median),
    min: text(min),
    max: text(max),
  };
}
