import { IndicatorOption } from '../../../interfaces/catalog';
import { PlaceArtifact } from '../../../interfaces/place';
import { FlaggedPoint, flaggedSeries } from '../../../shared/analytics/flags';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { placeFilesSeries } from '../../../shared/analytics/place-file-profile';
import { LineSeries } from '../../../shared/charts/line-chart/line-chart.component';

/** What the lines of the comparison chart are drawn from. */
export interface CompareSeriesInput {
  readonly option: IndicatorOption | undefined;
  /** Each compared place's series from its place file; null when the dataset is read instead. */
  readonly fromFiles: ReadonlyMap<string, FlaggedPoint[]> | null;
  /** The place files loaded so far. */
  readonly files: ReadonlyMap<string, PlaceArtifact | null> | undefined;
  /** Every observation of the dataset, when it is read. */
  readonly index: ObservationIndex | undefined;
  readonly selection: readonly string[];
  readonly name: (id: string) => string;
  readonly color: (id: string) => string;
}

/** One line per compared place with values, with the model band around it when the indicator has one. */
export function compareSeries(input: CompareSeriesInput): LineSeries[] {
  const { option, fromFiles, files, index, selection } = input;
  if (!option || (!fromFiles && (!index || index.datasetId !== option.dataset.id))) {
    return [];
  }
  const pointsOf = (id: string) =>
    fromFiles
      ? (fromFiles.get(id) ?? [])
      : flaggedSeries(index!, option.dataset, option.indicator.id, id);
  // The model band around each line (ADR-0041 amendment), from the dataset's bound indicators.
  const band = option.indicator.band;
  const boundOf = (indicatorId: string): ((id: string) => FlaggedPoint[]) => {
    const fromBoundFiles =
      fromFiles && files
        ? placeFilesSeries(
            files,
            selection.filter((id) => files.has(id)),
            option.dataset,
            indicatorId,
          )
        : null;
    return (id) =>
      fromBoundFiles
        ? (fromBoundFiles.get(id) ?? [])
        : index
          ? flaggedSeries(index, option.dataset, indicatorId, id)
          : [];
  };
  const low = band ? boundOf(band.low) : null;
  const high = band ? boundOf(band.high) : null;
  return selection
    .map((id) => {
      const lows = low?.(id) ?? [];
      const highs = high?.(id) ?? [];
      return {
        id,
        name: input.name(id),
        color: input.color(id),
        points: pointsOf(id),
        ...(band && lows.length > 0 && highs.length > 0
          ? { band: { label: band.label, low: lows, high: highs } }
          : {}),
      };
    })
    .filter((s) => s.points.length > 0);
}
