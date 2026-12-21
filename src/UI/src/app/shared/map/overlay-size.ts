import { OverlayInfo } from '../../interfaces/catalog';
import { drawsFile } from './overlay-time';

/**
 * A byte count as the page's locale writes it, in decimal units as servers and browsers count them: "820 kB" below
 * 1 MB (whole kB), "1.3 MB" from 1 MB (one decimal). Empty when unknown, so nothing is shown for an older catalog.
 */
export function byteSizeText(bytes: number | null | undefined, locale: string): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
    return '';
  }
  const small = bytes < 1_000_000;
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: small ? 'kilobyte' : 'megabyte',
    maximumFractionDigits: small ? 0 : 1,
    minimumFractionDigits: small ? 0 : 1,
  }).format(small ? Math.max(1, Math.round(bytes / 1000)) : bytes / 1_000_000);
}

/**
 * What switching an overlay on costs, from the catalog: one drawn from its GeoJSON (untiled, or `year` is the file's
 * period) loads the whole file (`byteSize`); one drawn from tiles reads only those in view, so its archive's size is the
 * most it can fetch (`upTo`). Null when the catalog gives no size (written before it did).
 */
export function overlayLoadSize(
  info: OverlayInfo,
  year: string | null = null,
): { readonly bytes: number; readonly upTo: boolean } | null {
  if (info.tiles && !drawsFile(info, year)) {
    return info.tiles.byteSize ? { bytes: info.tiles.byteSize, upTo: true } : null;
  }
  return info.byteSize ? { bytes: info.byteSize, upTo: false } : null;
}
