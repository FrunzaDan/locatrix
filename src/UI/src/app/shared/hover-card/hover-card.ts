/**
 * The hover card (idea 1, 2026-12-10): what a map place or a chart dot shows under the pointer, one look for both. A
 * title and its parent, the value lines the host already writes, where the value falls between the lowest and the
 * highest shown (with the reference marked), the rank in words, a small trend of recent years, and what a click does.
 * Built as DOM with `textContent` only (the map's popup takes it as is; a chart's tooltip takes its `outerHTML`), so
 * no text is ever read as markup. Styled by `.lx-hover-card` in `styles.scss`.
 */

/** Where a value falls among the values shown: 0 at the lowest, 1 at the highest. */
export interface HoverPosition {
  /** The axis or indicator, when a card shows more than one bar ("GDP per inhabitant"). */
  readonly label?: string;
  readonly share: number;
  /** The reference's place on the same bar (the country's value), when there is one. */
  readonly reference?: number | null;
  readonly low: string;
  readonly high: string;
}

/** A small series for the card's trend line, oldest first. */
export interface HoverTrend {
  readonly values: readonly number[];
  /** What it covers, in words ("2015–2024"). */
  readonly label: string;
}

export interface HoverCardModel {
  readonly title: string;
  /** The place's parent or level ("Cluj County"); omitted when unknown. */
  readonly subtitle?: string | null;
  readonly lines: readonly string[];
  readonly positions?: readonly HoverPosition[];
  /** "12th highest of 42"; omitted for unranked values. */
  readonly rank?: string | null;
  readonly trend?: HoverTrend | null;
  /** What a click does ("Click to open the place"). */
  readonly hint?: string | null;
}

const SVG = 'http://www.w3.org/2000/svg';

/** A share clamped to the bar (a value outside the range shown sits at an end). */
export function clampShare(share: number): number {
  return Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0;
}

/** Where `value` falls between `low` and `high` (0–1); 0.5 when they are equal. */
export function shareOf(value: number, low: number, high: number): number {
  return high > low ? clampShare((value - low) / (high - low)) : 0.5;
}

/** The SVG path of a trend line through `values` in a `width` × `height` box; empty for fewer than two values. */
export function trendPath(values: readonly number[], width: number, height: number): string {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length < 2) {
    return '';
  }
  const low = Math.min(...finite);
  const high = Math.max(...finite);
  const step = width / (finite.length - 1);
  return finite
    .map((v, i) => {
      const y = high > low ? height - ((v - low) / (high - low)) * height : height / 2;
      return `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

/** The card as DOM. */
export function renderHoverCard(model: HoverCardModel, doc: Document = document): HTMLElement {
  const card = doc.createElement('div');
  card.className = 'lx-hover-card';
  const add = (tag: string, className: string, text?: string): HTMLElement => {
    const el = doc.createElement(tag);
    el.className = className;
    if (text !== undefined) {
      el.textContent = text;
    }
    card.append(el);
    return el;
  };
  add('strong', 'lx-hc-title', model.title);
  if (model.subtitle) {
    add('div', 'lx-hc-sub', model.subtitle);
  }
  for (const line of model.lines) {
    add('div', 'lx-hc-line', line);
  }
  for (const p of model.positions ?? []) {
    const block = add('div', 'lx-hc-pos');
    if (p.label) {
      const label = doc.createElement('div');
      label.className = 'lx-hc-pos-label';
      label.textContent = p.label;
      block.append(label);
    }
    const bar = doc.createElement('div');
    bar.className = 'lx-hc-bar';
    if (p.reference !== null && p.reference !== undefined) {
      const ref = doc.createElement('span');
      ref.className = 'lx-hc-ref';
      ref.style.left = `${(clampShare(p.reference) * 100).toFixed(1)}%`;
      bar.append(ref);
    }
    const mark = doc.createElement('span');
    mark.className = 'lx-hc-mark';
    mark.style.left = `${(clampShare(p.share) * 100).toFixed(1)}%`;
    bar.append(mark);
    block.append(bar);
    const ends = doc.createElement('div');
    ends.className = 'lx-hc-ends';
    const low = doc.createElement('span');
    low.textContent = p.low;
    const high = doc.createElement('span');
    high.textContent = p.high;
    ends.append(low, high);
    block.append(ends);
  }
  if (model.rank) {
    add('div', 'lx-hc-rank', model.rank);
  }
  if (model.trend) {
    appendTrend(card, model.trend, doc);
  }
  if (model.hint) {
    add('div', 'lx-hc-hint', model.hint);
  }
  return card;
}

/** Adds (or replaces) the trend line of a card already shown: the map's card gets it once the place's file loads. */
export function appendTrend(card: HTMLElement, trend: HoverTrend, doc: Document = document): void {
  card.querySelector('.lx-hc-trend')?.remove();
  const path = trendPath(trend.values, 120, 24);
  if (!path) {
    return;
  }
  const block = doc.createElement('div');
  block.className = 'lx-hc-trend';
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('width', '120');
  svg.setAttribute('height', '26');
  svg.setAttribute('viewBox', '0 -1 120 26');
  svg.setAttribute('aria-hidden', 'true');
  const line = doc.createElementNS(SVG, 'path');
  line.setAttribute('d', path);
  svg.append(line);
  const label = doc.createElement('span');
  label.textContent = trend.label;
  block.append(svg, label);
  const hint = card.querySelector('.lx-hc-hint');
  card.insertBefore(block, hint);
}

/** The card as HTML, for a chart's tooltip (built from text nodes, so already escaped). */
export function hoverCardHtml(model: HoverCardModel, doc: Document = document): string {
  return renderHoverCard(model, doc).outerHTML;
}
