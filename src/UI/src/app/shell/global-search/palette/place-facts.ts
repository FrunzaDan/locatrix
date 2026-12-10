import { IndicatorRef } from '../../../interfaces/catalog';
import { PlaceArtifact } from '../../../interfaces/place';

/** A published value of the place, picked from its file (ADR-0037) for the palette's preview. */
export interface PlaceFact {
  readonly ref: IndicatorRef;
  readonly value: number;
  readonly period: string;
}

/**
 * The place's latest population from its file: the first of `candidates` (the populations published at its level,
 * best first: `populationsAt` in `shared/indicators/indicator-concepts.ts`) that the file holds a latest value of;
 * null when it holds none. Picked as published, never computed.
 */
export function populationFact(
  file: PlaceArtifact | null,
  candidates: readonly IndicatorRef[],
): PlaceFact | null {
  if (!file) {
    return null;
  }
  for (const ref of candidates) {
    const latest = file.datasets
      .find((d) => d.id === ref.datasetId)
      ?.indicators.find((i) => i.id === ref.indicatorId)?.latest;
    if (latest) {
      return { ref, value: latest.value, period: latest.period };
    }
  }
  return null;
}
