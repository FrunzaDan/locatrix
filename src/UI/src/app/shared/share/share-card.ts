import { wrapText } from '../export/image-credits';
import { chartInk, categoricalColor } from '../../core/theme/palette';

/** The card's size in pixels (the usual size of a link preview). */
export const CARD_SIZE = { width: 1200, height: 630 } as const;

const PAD = 56;
const GUTTER = 40;
const ELLIPSIS = '…';

/** One value on the card: all four lines are shown, a value never without its period and source. */
export interface CardValue {
  readonly label: string;
  /** The value with its unit, as the page prints it. */
  readonly value: string;
  /** "2024", "March 2024"; with a flag's words when the source flags the value. */
  readonly period: string;
  /** The source's name. */
  readonly source: string;
}

/** What the card says. */
export interface ShareCardModel {
  readonly siteName: string;
  readonly title: string;
  /** "County, in Cluj County": level and parent. */
  readonly subtitle: string;
  readonly values: readonly CardValue[];
  /** "Sources: … (licence); …". */
  readonly credits: string;
  /** The place page's address. */
  readonly address: string;
}

/** Width in pixels of a text in a font (`ctx.measureText` in the app, a stub in tests). */
export type MeasureFont = (text: string, font: string) => number;

/** A piece of the laid-out card. */
export type CardPiece =
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly color: string;
    }
  | {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly font: string;
      readonly color: string;
    };

/** The text cut at the end with an ellipsis so that it is no wider than `maxWidth`; whole when it fits. */
export function ellipsize(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string {
  if (measure(text) <= maxWidth) {
    return text;
  }
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(`${text.slice(0, mid).trimEnd()}${ELLIPSIS}`) <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low === 0 ? ELLIPSIS : `${text.slice(0, low).trimEnd()}${ELLIPSIS}`;
}

/**
 * The largest size from `sizes` (descending) at which `text` fits `maxWidth`; when even the smallest does not fit,
 * the smallest with the text ellipsized. Returns the size and the text to draw.
 */
export function fitText(
  text: string,
  maxWidth: number,
  sizes: readonly number[],
  measure: (text: string, size: number) => number,
): { readonly size: number; readonly text: string } {
  for (const size of sizes) {
    if (measure(text, size) <= maxWidth) {
      return { size, text };
    }
  }
  const smallest = sizes[sizes.length - 1];
  return { size: smallest, text: ellipsize(text, maxWidth, (t) => measure(t, smallest)) };
}

/** Wraps to `maxLines` lines; what does not fit ends the last line with an ellipsis. */
export function clampLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  measure: (text: string) => number,
): string[] {
  const lines = wrapText(text, maxWidth, measure);
  if (lines.length <= maxLines) {
    return lines;
  }
  const kept = lines.slice(0, maxLines);
  const rest = [kept[maxLines - 1], ...lines.slice(maxLines)].join(' ');
  kept[maxLines - 1] = ellipsize(rest, maxWidth, measure);
  return kept;
}

const font = (weight: number, size: number, family: string) => `${weight} ${size}px ${family}`;

/**
 * Lays the card out on its 1200×630 canvas (light colours of the chart palette): site name, place name, level and
 * parent, up to four values in two columns (label, value, period and source under it), a rule, the sources and
 * licences (two lines at most) and the page address. Pure: the measure function is the only thing it asks of a canvas.
 */
export function layoutShareCard(
  model: ShareCardModel,
  measure: MeasureFont,
  family: string,
): CardPiece[] {
  const ink = chartInk('light');
  const width = CARD_SIZE.width - 2 * PAD;
  const pieces: CardPiece[] = [
    { kind: 'rect', x: 0, y: 0, w: CARD_SIZE.width, h: CARD_SIZE.height, color: ink.surface },
    { kind: 'rect', x: 0, y: 0, w: 14, h: CARD_SIZE.height, color: categoricalColor(0) },
  ];
  const text = (x: number, y: number, t: string, f: string, color: string): void => {
    pieces.push({ kind: 'text', x, y, text: t, font: f, color });
  };
  const fitted = (t: string, maxWidth: number, weight: number, sizes: readonly number[]) =>
    fitText(t, maxWidth, sizes, (s, size) => measure(s, font(weight, size, family)));

  text(
    PAD,
    40,
    ellipsize(model.siteName, width, (t) => measure(t, font(600, 24, family))),
    font(600, 24, family),
    ink.secondary,
  );
  const title = fitted(model.title, width, 700, [68, 56, 46, 38]);
  text(PAD, 80, title.text, font(700, title.size, family), ink.primary);
  const subtitle = fitted(model.subtitle, width, 400, [30, 26]);
  text(PAD, 162, subtitle.text, font(400, subtitle.size, family), ink.secondary);

  const columnWidth = (width - GUTTER) / 2;
  model.values.slice(0, 4).forEach((v, i) => {
    const x = PAD + (i % 2) * (columnWidth + GUTTER);
    const y = 230 + Math.floor(i / 2) * 134;
    const label = fitted(v.label, columnWidth, 400, [24, 21]);
    text(x, y, label.text, font(400, label.size, family), ink.secondary);
    const value = fitted(v.value, columnWidth, 700, [56, 46, 38, 30]);
    text(x, y + 30, value.text, font(700, value.size, family), ink.primary);
    const meta = `${v.period} · ${v.source}`;
    const shown = fitted(meta, columnWidth, 400, [22, 19]);
    text(x, y + 96, shown.text, font(400, shown.size, family), ink.secondary);
  });

  pieces.push({ kind: 'rect', x: PAD, y: 508, w: width, h: 2, color: ink.grid });
  const small = font(400, 19, family);
  clampLines(model.credits, width, 2, (t) => measure(t, small)).forEach((line, i) => {
    text(PAD, 520 + i * 25, line, small, ink.secondary);
  });
  const address = font(600, 21, family);
  text(
    PAD,
    582,
    ellipsize(model.address, width, (t) => measure(t, address)),
    address,
    ink.primary,
  );
  return pieces;
}

/** The part of a canvas 2D context the card draws with (a fake in tests). */
export interface CardContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
}

/** Draws laid-out pieces; a text's `y` is the top of its line. */
export function drawShareCard(ctx: CardContext, pieces: readonly CardPiece[]): void {
  ctx.textBaseline = 'top';
  for (const piece of pieces) {
    ctx.fillStyle = piece.color;
    if (piece.kind === 'rect') {
      ctx.fillRect(piece.x, piece.y, piece.w, piece.h);
    } else {
      ctx.font = piece.font;
      ctx.fillText(piece.text, piece.x, piece.y);
    }
  }
}
