import { OverlayInfo } from '../../../interfaces/catalog';
import { overlayYears } from '../../../shared/map/overlay-time';

/**
 * What an `otime=` link (ADR-0045) asks for that the map cannot show, so God's Eye says so instead of falling back
 * silently (wave 15): a year the overlay does not cover (the latest is shown), or a part that is not
 * `<overlay shown by year>:<year>` (ignored).
 */
export type OverlayTimeProblem =
  | {
      readonly kind: 'year';
      readonly overlay: OverlayInfo;
      readonly year: string;
      /** The year shown instead: the overlay's latest. */
      readonly shown: string;
    }
  | { readonly kind: 'part'; readonly text: string };

/** The problems of an `otime=` value against the catalog's overlays, in link order; none for a good or empty link. */
export function overlayTimeProblems(
  text: string | null | undefined,
  overlays: readonly OverlayInfo[],
): OverlayTimeProblem[] {
  const problems: OverlayTimeProblem[] = [];
  for (const part of (text ?? '').split(',').map((p) => p.trim())) {
    if (!part) {
      continue;
    }
    const colon = part.lastIndexOf(':');
    const year = part.slice(colon + 1);
    const overlay = colon > 0 ? overlays.find((o) => o.id === part.slice(0, colon)) : undefined;
    const years = overlay ? overlayYears(overlay) : [];
    if (!overlay || years.length === 0 || !/^\d{4}$/.test(year)) {
      problems.push({ kind: 'part', text: part });
    } else if (!years.includes(year)) {
      problems.push({ kind: 'year', overlay, year, shown: years[0] });
    }
  }
  return problems;
}
