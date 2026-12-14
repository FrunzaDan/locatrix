/**
 * Parts of an overlay's catalog entry (`OverlayInfo` in `catalog.ts`, Locatrix.Domain/Catalog/OverlayModels.cs): how it
 * is filtered in time and its vector tiles. Checked against the artifact JSON Schemas in `contract.ts` (ADR-0033).
 */
import type { OverlayTimeResolution } from './generated/artifacts';

/** How an overlay is filtered in time (ADR-0045): a `date` property and the period length. */
export interface OverlayTime {
  readonly property: string;
  readonly resolution: OverlayTimeResolution;
}

/** A PMTiles archive with one MVT layer; its features carry `id`, `name` and the properties that have a value. */
export interface OverlayTiles {
  readonly path: string;
  readonly layer: string;
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly byteSize?: number; // Bytes of the archive: the most the map can fetch (it reads only the tiles in view).
}
