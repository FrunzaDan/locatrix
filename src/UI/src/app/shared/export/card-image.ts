import { CHART_INK } from '../../core/theme/palette';
import { FOOTER_METRICS, FooterStyle, MeasureText, wrapText } from './image-credits';

/**
 * A small line read off a sparkline's SVG (coordinates in the SVG's own box): one run of points per polyline, so a
 * break or a gap in the series stays a break in the image (ADR-0080 idea 3).
 */
export interface CardSpark {
  readonly segments: readonly (readonly (readonly [number, number])[])[];
  readonly last: readonly [number, number] | null;
  readonly width: number;
  readonly height: number;
  readonly color: string;
}

export interface CardCell {
  readonly text: string;
  readonly spark?: CardSpark;
}

export interface CardTable {
  readonly caption: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly CardCell[])[];
  /** Per column: its values are numbers, so they are set right-aligned. */
  readonly numeric: readonly boolean[];
}

/** What a place page's category card shows on screen: its heading and each dataset's table. */
export interface CardModel {
  readonly title: string;
  readonly tables: readonly CardTable[];
}

/** A piece of the drawn card; `y` is the top of a text line, `x` its left edge (right edge when `align` is right). */
export type CardItem =
  | {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly style: FooterStyle;
      readonly bold: boolean;
      readonly align: 'left' | 'right';
    }
  | { readonly kind: 'rule'; readonly x: number; readonly y: number; readonly width: number }
  | { readonly kind: 'spark'; readonly x: number; readonly y: number; readonly spark: CardSpark };

export interface CardLayout {
  readonly height: number;
  readonly items: readonly CardItem[];
}

/** Text of an element as on screen: without hidden helper text, icons and drawings. */
export function visibleText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }
  if (!(node instanceof Element)) {
    return '';
  }
  const tag = node.tagName.toLowerCase();
  if (tag === 'svg' || tag === 'lx-icon' || node.classList.contains('lx-visually-hidden')) {
    return '';
  }
  const block = tag === 'div' || tag === 'p' || tag === 'br';
  const inner = [...node.childNodes].map(visibleText).join('');
  return block ? ` ${inner} ` : inner;
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function readSpark(cell: Element): CardSpark | undefined {
  // Any other drawing (a category's icon beside a name) is no sparkline: the cell keeps its text.
  const svg = [...cell.querySelectorAll('svg')].find((s) =>
    s.querySelector('polyline, circle.end'),
  );
  if (!svg) {
    return undefined;
  }
  const segments = [...svg.querySelectorAll('polyline')]
    .map((poly) =>
      (poly.getAttribute('points') ?? '')
        .split(/\s+/)
        .filter((p) => p.includes(','))
        .map((p) => p.split(',').map(Number))
        .filter((p): p is [number, number] => p.length === 2 && p.every((n) => Number.isFinite(n))),
    )
    .filter((points) => points.length > 0);
  const circle = svg.querySelector('circle.end');
  const cx = Number(circle?.getAttribute('cx'));
  const cy = Number(circle?.getAttribute('cy'));
  return {
    segments,
    last: circle && Number.isFinite(cx) && Number.isFinite(cy) ? [cx, cy] : null,
    width: Number(svg.getAttribute('width')) || 96,
    height: Number(svg.getAttribute('height')) || 24,
    color: svg.querySelector('polyline')?.getAttribute('stroke') ?? CHART_INK.primary,
  };
}

/** A heading's text; its muted ending (`.period`: a period or a level, set apart by a gap on screen) after a dot. */
function readTitle(heading: Element): string {
  const ending = heading.querySelector(':scope > .period');
  const parts = [...heading.childNodes].filter((n) => n !== ending);
  return [parts.map(visibleText).join(''), ending ? visibleText(ending) : '']
    .map(clean)
    .filter(Boolean)
    .join(' · ');
}

/**
 * Reads what a category card shows (heading, and per table its caption, headers and cells) from the page, so the
 * image says what the screen says. Columns whose header is visually hidden (the link to the map) are left out.
 */
export function readCard(card: HTMLElement): CardModel {
  const title = readTitle(card.querySelector('h2, h3') ?? card);
  const tables = [...card.querySelectorAll('table')].map((table): CardTable => {
    const headCells = [...table.querySelectorAll('thead th')];
    const keep = headCells.map((th) => clean(visibleText(th)) !== '');
    const pick = <T>(cells: readonly T[]): T[] => cells.filter((_, i) => keep[i] ?? true);
    return {
      caption: clean(visibleText(table.querySelector('caption') ?? document.createTextNode(''))),
      headers: pick(headCells.map((th) => clean(visibleText(th)))),
      numeric: pick(headCells.map((th) => th.classList.contains('num'))),
      rows: [...table.querySelectorAll('tbody tr')].map((tr) =>
        pick(
          [...tr.children].map((cell): CardCell => {
            const spark = readSpark(cell);
            return spark ? { text: '', spark } : { text: clean(visibleText(cell)) };
          }),
        ),
      ),
    };
  });
  return { title, tables };
}

const SPARK_COLUMN = 110;
/** Space a cell keeps free of its column's width (`line` wraps in the width minus this). */
const CELL_PADDING = 10;

/** Width of the widest word of a text. */
export function widestWord(text: string, measure: (text: string) => number): number {
  return Math.max(0, ...text.split(/\s+/).map((w) => measure(w)));
}

/**
 * Raises each column to its minimum and takes the surplus back from the columns that are above theirs, in proportion,
 * so the columns still add up to `total`. When the minimums alone exceed `total` they are kept (the words come first).
 */
export function fitColumns(
  widths: readonly number[],
  mins: readonly number[],
  total: number,
): number[] {
  const raised = widths.map((w, c) => Math.max(w, mins[c]));
  const excess = raised.reduce((a, b) => a + b, 0) - total;
  const spare = raised.reduce((a, w, c) => a + (w - mins[c]), 0);
  if (excess <= 0 || spare <= 0) {
    return raised;
  }
  const keep = Math.max(0, 1 - excess / spare);
  return raised.map((w, c) => mins[c] + (w - mins[c]) * keep);
}

/**
 * Lays the card out in a `width`-pixel box: heading, then each table with its caption, header row and rows. The
 * trend column is fixed; the others share the rest by the longest text in them, so a number column stays narrow.
 */
export function layoutCard(model: CardModel, width: number, measure: MeasureText): CardLayout {
  const m = FOOTER_METRICS;
  const pad = m.padding;
  const inner = Math.max(120, width - 2 * pad);
  const items: CardItem[] = [];
  let y = pad;
  const wrap = (text: string, maxWidth: number, style: FooterStyle): string[] =>
    wrapText(text, maxWidth, (t) => measure(t, style));

  for (const line of wrap(model.title, inner, 'title')) {
    items.push({ kind: 'text', x: pad, y, text: line, style: 'title', bold: true, align: 'left' });
    y += m.title.line;
  }
  y += m.blockGap;

  for (const table of model.tables) {
    for (const line of wrap(table.caption, inner, 'body')) {
      items.push({ kind: 'text', x: pad, y, text: line, style: 'body', bold: true, align: 'left' });
      y += m.body.line;
    }
    y += 2;
    const sparkColumns = table.headers.map((_, c) => table.rows.some((r) => r[c]?.spark));
    const fixed = sparkColumns.filter(Boolean).length * SPARK_COLUMN;
    const wants = table.headers.map((h, c) =>
      sparkColumns[c]
        ? 0
        : Math.min(
            inner * 0.4,
            Math.max(
              measure(h, 'small'),
              ...table.rows.map((r) => measure(r[c]?.text ?? '', 'body')),
            ) + 12,
          ),
    );
    const total = wants.reduce((a, b) => a + b, 0) || 1;
    const room = Math.max(0, inner - fixed);
    // A column is never narrower than its widest word (headers are drawn bold: 10 % margin), so no word breaks in
    // the middle; the others give way. Only when the words alone exceed the card does a word still break.
    const mins = table.headers.map((h, c) =>
      sparkColumns[c]
        ? SPARK_COLUMN
        : Math.max(
            widestWord(h, (t) => measure(t, 'small')) * 1.1,
            ...table.rows.map((r) => widestWord(r[c]?.text ?? '', (t) => measure(t, 'body'))),
          ) + CELL_PADDING,
    );
    const widths = fitColumns(
      wants.map((w, c) => (sparkColumns[c] ? SPARK_COLUMN : (w / total) * room)),
      mins,
      inner,
    );
    const lefts = widths.map((_, c) => pad + widths.slice(0, c).reduce((a, b) => a + b, 0));

    const line = (
      cells: readonly string[],
      style: FooterStyle,
      bold: boolean,
      sparks?: readonly (CardSpark | undefined)[],
    ) => {
      const wrapped = cells.map((text, c) =>
        text ? wrap(text, Math.max(20, widths[c] - CELL_PADDING), style) : [],
      );
      const rows = Math.max(1, ...wrapped.map((w) => w.length));
      const rowHeight = Math.max(rows * m[style].line, sparks?.some((s) => s) ? 28 : 0);
      wrapped.forEach((parts, c) => {
        const right = table.numeric[c] ?? false;
        parts.forEach((part, i) =>
          items.push({
            kind: 'text',
            x: right ? lefts[c] + widths[c] - 10 : lefts[c],
            y: y + 2 + i * m[style].line,
            text: part,
            style,
            bold,
            align: right ? 'right' : 'left',
          }),
        );
        const spark = sparks?.[c];
        if (spark) {
          items.push({ kind: 'spark', x: lefts[c], y: y + 2, spark });
        }
      });
      y += rowHeight + 4;
      items.push({ kind: 'rule', x: pad, y: y - 2, width: inner });
    };

    line(table.headers, 'small', true);
    for (const row of table.rows) {
      line(
        row.map((c) => c.text),
        'body',
        false,
        row.map((c) => c.spark),
      );
    }
    y += m.blockGap + 4;
  }
  return { height: Math.ceil(y), items };
}
