import { OverlayInfo } from '../../../interfaces/catalog';
import { formatNumber } from '../../../core/i18n/format';

/**
 * What the catalog says of an overlay's downloadable GeoJSON next to the layer drawn: a tiled overlay's file may hold
 * only one period of it or an overview (ADR-0016, ADR-0045), while `featureCount` counts every feature of the tiles.
 */

/**
 * Whether the GeoJSON is not the whole layer: the catalog counts fewer features in it (`fileFeatureCount`). A catalog
 * without that count says nothing of the file, so nothing is said here either.
 */
export function isPartialFile(info: OverlayInfo): boolean {
  return info.fileFeatureCount !== undefined && info.fileFeatureCount < info.featureCount;
}

/** Said beside the download of a file that is not the whole layer; empty for any other. */
export function partialFileNote(info: OverlayInfo): string {
  return isPartialFile(info)
    ? $localize`:Beside the download of a map layer's file that does not hold every feature of the layer; count is the layer's number of features@@godsEye.overlay.partialFile:Only a part or an overview of the layer, not each of its features (${formatNumber(info.featureCount)}:count:). The layer's notes say what the file holds.`
    : '';
}
