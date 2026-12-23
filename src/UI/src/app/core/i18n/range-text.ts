/**
 * A formatted number, then its unit ("136.6 people per km²", "12 %"): the number, and the rest with its space. A unit
 * never starts with a digit or a separator, or "12,900" would read as 12 of the unit ",900".
 */
const NUMBER_THEN_UNIT =
  /^([+\-−]?\d(?:[\d.,\u00a0\u202f' ]*\d)?)([ \u00a0\u202f]?[^\d.,\u00a0\u202f' ].*)$/;

function split(text: string): readonly [number: string, unit: string] {
  const m = NUMBER_THEN_UNIT.exec(text);
  return m ? [m[1], m[2]] : [text, ''];
}

/** Romanian puts "de" before a counted unit from 20 up ("8 farmacii", "958 de farmacii"): the unit is the same. */
const LINKING_DE = /^([ \u00a0\u202f])de[ \u00a0\u202f]/;

/**
 * Two formatted values as a range that says their unit once: "1.2 – 3.4 km", "8 – 958 de farmacii", "1.2 thousand – 3.4
 * million lei".
 */
export function rangeText(from: string, to: string): string {
  return from === to ? from : `${rangeStart(from, to)} – ${to}`;
}

/** The first value of a range as it is written before the last: without its unit when both have the same. */
export function rangeStart(from: string, to: string): string {
  const [low, lowUnit] = split(from);
  const [, highUnit] = split(to);
  return lowUnit === highUnit || lowUnit === highUnit.replace(LINKING_DE, '$1') ? low : from;
}

/**
 * The unit all of a list's formatted values share when it is too long to repeat on every line; '' when they differ or
 * it is short ("%", "km"), so it stays beside each number.
 */
export function longSharedUnit(texts: readonly string[], longerThan = 12): string {
  const units = new Set(texts.map((t) => split(t)[1]));
  const [unit] = units;
  return units.size === 1 && unit.trim().length > longerThan ? unit : '';
}

/** `text` without the `unit` it ends with. */
export function withoutUnit(text: string, unit: string): string {
  return unit && text.endsWith(unit) ? text.slice(0, -unit.length) : text;
}
