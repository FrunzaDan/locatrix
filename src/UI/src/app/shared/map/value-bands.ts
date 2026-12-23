import { BandRating, OverlayProperty, ValueBand } from '../../interfaces/catalog';
import { formatNumber, formatValue } from '../../core/i18n/format';
import { STATUS } from '../../core/theme/palette';
import { IconName } from '../../core/config/icons.constants';

/** How each rating is drawn: status colour, icon, and a point radius that grows with severity (a second cue). */
export const BAND_STYLE: Readonly<
  Record<
    BandRating,
    {
      readonly color: string;
      readonly icon: IconName;
      readonly radius: number;
      readonly rank: number;
    }
  >
> = {
  good: { color: STATUS.good, icon: 'check_circle', radius: 5, rank: 0 },
  fair: { color: STATUS.warning, icon: 'warning', radius: 6.5, rank: 1 },
  poor: { color: STATUS.critical, icon: 'error', radius: 8, rank: 2 },
};

/** The band a value falls in: the first whose bound it does not exceed (a value equal to a limit meets it). */
export function bandOf(bands: readonly ValueBand[], value: number): ValueBand {
  return bands.find((b) => b.upTo === undefined || value <= b.upTo) ?? bands[bands.length - 1];
}

/**
 * The band of a value as the reader sees it, rounded to the property's decimals: a mean of 20.01 is written 20.0, and
 * "20.0" meets a limit of 20.
 */
export function shownBand(property: OverlayProperty, value: number): ValueBand | null {
  const scale = 10 ** (property.decimals ?? 0);
  return property.bands ? bandOf(property.bands, Math.round(value * scale) / scale) : null;
}

/** The range of band `index` in words: "Up to 20 µg/m³", "Over 20, up to 40 µg/m³", "Over 40 µg/m³". */
export function bandRangeText(property: OverlayProperty, index: number): string {
  const bands = property.bands ?? [];
  const unit = property.unit ?? '';
  // Limits are usually whole numbers: no trailing ".0".
  const digits = (n: number) => (Number.isInteger(n) ? 0 : (property.decimals ?? 0));
  const upTo = bands[index]?.upTo ?? null;
  const above = index > 0 ? (bands[index - 1].upTo ?? null) : null;
  if (above === null) {
    if (upTo === null) {
      return '';
    }
    const limit = formatValue(upTo, unit, digits(upTo));
    return $localize`:Range of the lowest value band, e.g. Up to 20 µg/m³@@places.valueBands.upTo:Up to ${limit}:limit:`;
  }
  if (upTo === null) {
    const limit = formatValue(above, unit, digits(above));
    return $localize`:Range of the highest value band, e.g. Over 40 µg/m³@@places.valueBands.over:Over ${limit}:limit:`;
  }
  const from = formatNumber(above, digits(above));
  const to = formatValue(upTo, unit, digits(upTo));
  return $localize`:Range of a middle value band, e.g. Over 20, up to 40 µg/m³@@places.valueBands.between:Over ${from}:from:, up to ${to}:to:`;
}
