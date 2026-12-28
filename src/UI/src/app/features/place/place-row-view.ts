import { Signal } from '@angular/core';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import {
  citedNationalText,
  comparisonText,
  comparisonWithValue,
  indicatorReference,
  referenceVerdictClass,
  verdictClass,
  verdictIcon,
  verdictOf,
} from '../../shared/colour/color-scale';
import { isJudged, valueFlag } from '../../shared/analytics/flags';
import {
  countOfText,
  countsBehind,
  countUnit,
  pooledCounts,
  pooledText,
} from '../../shared/analytics/small-groups';
import { formatPeriod, formatRank, formatValue } from '../../core/i18n/format';
import { meterFill } from '../../shared/analytics/place-motion';
import { PlaceIndicatorRow } from './place-file';
import { PlaceArtifact } from '../../interfaces/place';
import { AncestorPlace, SectionDataset } from './place-sections';
import {
  categoryLabel,
  isCategorical,
  isRanked,
  rankDirection,
} from '../../shared/indicators/indicator-traits';
import { bandRankWords, percentileWords } from '../../shared/analytics/distribution';
import { rankOrder } from '../../shared/analytics/insights';
import { compareLink, datasetLink, exploreLink, godsEyeLink } from '../../shared/url/app-links';
import { Comparison, DatasetView, RowView } from './place-dataset.component';

/**
 * What the place page's table rows are built from: the page's state, read as signals so that a view built inside a
 * `computed` depends on exactly what it reads.
 */
export interface PlaceViewContext {
  readonly catalog: CatalogStore;
  readonly entity: Signal<GeoEntity | undefined>;
  readonly level: Signal<GeoLevel | undefined>;
  readonly levelNoun: Signal<string>;
  readonly place: Signal<PlaceArtifact | null | undefined>;
  readonly isCountry: Signal<boolean>;
  readonly countryName: Signal<string>;
}

export function datasetView(ctx: PlaceViewContext, d: SectionDataset): DatasetView {
  return {
    dataset: d.dataset,
    from: d.from,
    sources: ctx.catalog.sources(d.dataset.sourceIds),
    rows: d.rows.map((r) => rowView(ctx, r, d.from)),
    compositions: d.compositions.map((c) => {
      const name = c.total?.name ?? d.dataset.title;
      const period = formatPeriod(c.period ?? undefined);
      return {
        key: c.totalId,
        caption: c.period
          ? $localize`:Caption of a full bar of the parts of a whole on a place's page; NAME is the total, e.g. Population by ethnicity (2021)@@placeSections.composition.caption:${name}:name: (${period}:period:)`
          : name,
        total: c.totalValue,
        parts: c.parts.map((p) => ({
          id: p.indicator.id,
          label: p.indicator.name,
          value: p.value,
        })),
      };
    }),
  };
}

/** The most decimals a value and its reference are given to tell them apart. */
const MOST_DECIMALS = 6;

/**
 * The decimals to write a value and its reference with, so that a value beside its reference never reads the same as it
 * ("0 units, lower than the average (0 units)"): the reference takes the decimals it needs, the value more than the
 * indicator's own only when its own rounding hides on which side it lies. Equal numbers keep the indicator's.
 */
export function decimalsApart(
  value: number,
  reference: number,
  decimals: number,
): { readonly value: number; readonly reference: number } {
  const side = Math.sign(value - reference);
  const tells = (ofValue: number, ofReference: number) =>
    Math.sign(Number(value.toFixed(ofValue)) - Number(reference.toFixed(ofReference))) === side;
  for (let d = decimals; d <= MOST_DECIMALS; d++) {
    if (tells(decimals, d)) {
      return { value: decimals, reference: d };
    }
  }
  for (let d = decimals + 1; d <= MOST_DECIMALS; d++) {
    if (tells(d, d)) {
      return { value: d, reference: d };
    }
  }
  return { value: decimals, reference: decimals };
}

/** The fewest decimals, from the indicator's own, with which two different values do not read the same. */
export function decimalsBetween(a: number, b: number, decimals: number): number {
  for (let d = decimals; d <= MOST_DECIMALS; d++) {
    if (a.toFixed(d) !== b.toFixed(d)) {
      return d;
    }
  }
  return decimals;
}

/**
 * A row as the table shows it. An ancestor's value is labelled as its own (in the template) and never compared
 * or ranked as the place's; a sensitive or categorical value has no rank, percentile or comparison (ADR-0048), and
 * a categorical one shows its label.
 */
export function rowView(
  ctx: PlaceViewContext,
  row: PlaceIndicatorRow,
  from: AncestorPlace | null = null,
): RowView {
  const latest = row.entry.latest;
  const { indicator, dataset } = row;
  const direction = rankDirection(indicator);
  const flag = valueFlag(dataset, latest?.flag);
  const placeId = from?.id ?? ctx.entity()?.id;
  const placeLevel = from?.level ?? ctx.level();
  const level = placeLevel && ctx.catalog.boundaryLevels().includes(placeLevel) ? placeLevel : null;
  const name = indicator.name;
  const own = !from && isRanked(indicator);
  // The country is the reference: it ranks among nothing.
  const ranked =
    own && !ctx.isCountry() && latest?.rank !== undefined && latest.rank !== null && latest.of >= 2
      ? {
          rank: latest.rank,
          of: latest.of,
          tied: latest.tied,
          percentile: latest.percentile ?? null,
        }
      : null;
  const categorical = isCategorical(indicator);
  const ref = { datasetId: dataset.id, indicatorId: indicator.id };
  const parentId = ctx.entity()?.parentId;
  const exploreView =
    level && placeId ? { level, place: placeId, period: latest?.period ?? null } : null;
  const compared = !own || !isJudged(flag) ? null : comparison(ctx, row);
  const rank = ranked ? formatRank(ranked.rank, ranked.of, rankOrder(direction)) : null;
  return {
    row,
    latest,
    value: categorical
      ? (categoryLabel(indicator, latest?.value) ?? formatValue(latest?.value, '', 0))
      : formatValue(latest?.value, indicator.unit, compared?.valueDecimals ?? indicator.decimals),
    flag,
    period: formatPeriod(latest?.period),
    comparison: compared,
    ...(from ? { counts: null, pooled: null } : countsView(ctx, row, !!flag?.smallGroup)),
    rank,
    percentile: percentileWords(ranked, direction, ctx.levelNoun()),
    meter: meterFill(ranked?.percentile),
    bandRank:
      ranked && latest?.bandOf
        ? bandRankWords(
            latest,
            ctx.place()?.peers.band,
            direction,
            ctx.catalog.levelCount(ctx.level(), latest.bandOf),
          )
        : null,
    explore: exploreView ? (exploreLink(ref, exploreView).queryParams ?? null) : null,
    godsEye: exploreView ? godsEyeLink(ref, { period: latest?.period, place: placeId }) : null,
    compare: placeId
      ? compareLink(ref, [
          placeId,
          ...(!from && parentId && parentId !== placeId ? [parentId] : []),
        ])
      : null,
    mapLabel: $localize`:Accessible name of the link that maps an indicator in Explore, e.g. Show Population on the map@@placePage.page.mapIndicator:Show ${name}:indicator: on the map`,
    godsEyeLabel: $localize`:Accessible name of the link that opens an indicator on God's Eye with the place, e.g. Show Population in God's Eye@@placeUx.row.godsEye:Show ${name}:indicator: in God’s Eye`,
    compareLabel: $localize`:Accessible name of the link that opens an indicator over time for the place and its parent, e.g. Show Population over time@@placeUx.row.compare:Show ${name}:indicator: over time`,
    indicatorLink: datasetLink(dataset.id, indicator.id),
    computed: indicator.formula
      ? 'formula'
      : placeLevel && indicator.derivedLevels.includes(placeLevel)
        ? 'sum'
        : null,
    labels:
      categorical && row.series.length > 1
        ? row.series
            .map(
              (p) => `${formatPeriod(p.period)}: ${categoryLabel(indicator, p.value) ?? p.value}`,
            )
            .join(' · ')
        : null,
    from,
    // The value's details (ADR-0084): the value's own place (an ancestor's for its value).
    place: from ?? ctx.entity() ?? null,
  };
}

/**
 * The counts behind a share ("3 of 11 candidates", ADR-0103) and, for a small group, the same counts of the last three
 * years together. Null where the catalog names none or the place's file lacks one.
 */
function countsView(
  ctx: PlaceViewContext,
  { indicator, entry }: PlaceIndicatorRow,
  small: boolean,
): Pick<RowView, 'counts' | 'pooled'> {
  const period = entry.latest?.period;
  const place = ctx.place();
  const counts = countsBehind(place, indicator, period);
  if (!counts) {
    return { counts: null, pooled: null };
  }
  const unit = countUnit(ctx.catalog, indicator);
  const pooled = small ? pooledCounts(place, indicator, period) : null;
  return {
    counts: countOfText(counts, unit),
    pooled: pooled ? pooledText(pooled, unit, indicator) : null,
  };
}

/**
 * The latest value against its reference, as on the maps (`indicatorReference`): a rate against the country's
 * value, a total against the mean of the peers; better/worse with a direction (ADR-0015), else higher/lower. The
 * average is given with its value, since the page shows only the place's.
 */
function comparison(ctx: PlaceViewContext, row: PlaceIndicatorRow): Comparison | null {
  const latest = row.entry.latest;
  if (!latest || ctx.isCountry()) {
    return null;
  }
  const reference = indicatorReference(
    latest.average !== undefined && latest.average !== null ? [latest.average] : [],
    row.indicator,
    { value: latest.countryValue ?? undefined, label: ctx.countryName() },
    latest.period,
  );
  if (!reference) {
    return null;
  }
  const verdict = verdictOf(latest.value, reference.value, reference.direction);
  const { unit, decimals } = row.indicator;
  const apart = decimalsApart(latest.value, reference.value, decimals);
  const format = (v: number) =>
    formatValue(v, unit, v === reference.value ? apart.reference : decimals);
  if (reference.cited) {
    // A cited target (ADR-0057): its value and act, and the country's value kept in words.
    return {
      text: comparisonWithValue(verdict, reference, format),
      icon: verdictIcon(verdict, reference.sense),
      tone: referenceVerdictClass(verdict, reference),
      citation: { text: reference.cited.citation, url: reference.cited.url },
      national: citedNationalText(reference, format),
      valueDecimals: apart.value,
    };
  }
  const text = comparisonText(verdict, reference);
  return {
    text: reference.heading ? `${text} (${format(reference.value)})` : text,
    valueDecimals: reference.heading ? apart.value : decimals,
    icon: verdictIcon(verdict, reference.sense),
    tone: verdictClass(verdict, reference.sense),
  };
}
