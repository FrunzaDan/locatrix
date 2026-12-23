import { ColorScale } from '../colour/color-scale';
import { formatAxisNumber, formatNumber } from '../../core/i18n/format';
import { chartInk, ColorTheme } from '../../core/theme/palette';
import { MapMark, MARK_SIDE } from '../map/choropleth-map/marker-canvas';

/**
 * What a downloaded image's footer says (wave 11, agent E; owner, question 6). Every line comes from what the screen
 * shows: the title and period, the legend's classes, "computed" and its notes when the values are computed
 * (ADR-0030), each source's attribution once and the disclaimer's short line. The basemap's attribution is read from
 * the map when it is drawn. Agent E adds the pure layout (lines that fit a width) here, with unit tests.
 */
export interface ImageFooter {
  /** "Population, 2024, by county", with the view's label when computed. */
  readonly title: string;
  /** The colour classes of the legend; absent for a chart. */
  readonly scale?: ColorScale;
  readonly format?: (value: number) => string;
  /** Whether the values are computed by Clar (ADR-0030). */
  readonly computed: boolean;
  /** The formula, the inputs and the places left out, for computed values. */
  readonly notes: readonly string[];
  /** Each source's attribution, once. */
  readonly attributions: readonly string[];
  /** The disclaimer's short line (`dataDisclaimer()`). */
  readonly disclaimer: string;
  /**
   * Said whether or not the values are computed: the sensitivity note and money basis (ADR-0048, ADR-0046) of a chart
   * without a colour scale, a band's label (ADR-0041 amendment). A map's scale carries its own (`ColorScale.notes`).
   */
  readonly caveats?: readonly string[];
  /** The layers drawn over a map's colours, with their marks. */
  readonly layers?: readonly FooterLayer[];
}

/** A layer drawn on the map as the footer explains it. */
export interface FooterLayer {
  readonly title: string;
  /** What it draws, kind by kind, without the kinds the reader switched off. One mark needs no label: it is the title's. */
  readonly marks: readonly (MapMark & { readonly label?: string })[];
  /** What the picture alone does not say: kinds left out, "not live". */
  readonly notes?: readonly string[];
}

/** Which type a footer line is set in. */
export type FooterStyle = 'title' | 'body' | 'small';

/** Pixel sizes of the footer: type sizes with their line heights, the padding and the legend swatch. */
export const FOOTER_METRICS = {
  padding: 16,
  swatch: 14,
  /** Space between a swatch and its label, and between two legend items. */
  swatchGap: 6,
  itemGap: 16,
  /** Space between the blocks of the footer. */
  blockGap: 6,
  title: { size: 17, line: 24 },
  body: { size: 13, line: 18 },
  small: { size: 11, line: 15 },
} as const;

/** The most pixels high an image is made (a place card can be 14,000 px at the export scale; apps choke on that). */
export const MAX_IMAGE_HEIGHT = 4096;

/**
 * The pixels per CSS pixel an image of `cssHeight` is drawn at: `scale`, or lower when `cssHeight * scale` would pass
 * `MAX_IMAGE_HEIGHT`. The whole picture is drawn at that scale, so nothing is cut; the footer says it was reduced.
 */
export function fitScale(cssHeight: number, scale: number, max = MAX_IMAGE_HEIGHT): number {
  return cssHeight * scale > max ? max / cssHeight : scale;
}

/** One axis of a correlation chart for its image's title. */
export interface TitleAxis {
  /** The axis label, e.g. "Population (2023)" or "Population, % change 2020–2024 (computed)". */
  readonly label: string;
  /** The indicator's name and the period of its values; null for a computed change (its label names its periods). */
  readonly name: string;
  readonly period: string | null;
}

/**
 * The names a correlation image's title puts before "against": when every axis shows values of the same one period,
 * the names alone and that period (the title says it once, "A against B (2023)"); otherwise each axis's own label.
 */
export function titleLabels(axes: readonly TitleAxis[]): {
  readonly labels: readonly string[];
  readonly period: string | null;
} {
  const period = axes[0]?.period ?? null;
  return period !== null && axes.length > 1 && axes.every((a) => a.period === period)
    ? { labels: axes.map((a) => a.name), period }
    : { labels: axes.map((a) => a.label), period: null };
}

/** Width of a text in a style, in pixels (a canvas context's `measureText` in the component, a stub in tests). */
export type MeasureText = (text: string, style: FooterStyle) => number;

/** A footer line: its type and words. Also what the downloaded image says, in reading order. */
export interface FooterLine {
  readonly style: FooterStyle;
  readonly text: string;
}

/** A piece drawn into the footer; `y` is the top of its line, `x` its left edge. */
export type FooterItem =
  | {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly style: FooterStyle;
    }
  | {
      readonly kind: 'swatch';
      readonly x: number;
      readonly y: number;
      readonly size: number;
      readonly color: string;
    }
  | { readonly kind: 'mark'; readonly x: number; readonly y: number; readonly mark: MapMark };

export interface FooterLayout {
  /** Pixels the footer takes under the map or chart. */
  readonly height: number;
  readonly items: readonly FooterItem[];
}

/**
 * Breaks a text into lines no wider than `maxWidth` at its spaces; a word wider than the line is cut where it no
 * longer fits. Blank text gives no lines.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) {
      lines.push(line);
    }
    let rest = word;
    while (rest && measure(rest) > maxWidth && rest.length > 1) {
      let cut = rest.length - 1;
      while (cut > 1 && measure(rest.slice(0, cut)) > maxWidth) {
        cut--;
      }
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    line = rest;
  }
  if (line) {
    lines.push(line);
  }
  return lines;
}

/** The legend's classes as swatch colour and label, the no-data swatch last. */
export function legendEntries(
  footer: ImageFooter,
): { readonly color: string; readonly label: string }[] {
  const scale = footer.scale;
  if (!scale) {
    return [];
  }
  const format = footer.format ?? formatAxisNumber;
  return [
    ...scale.classes.map((c) => ({
      color: c.color,
      // A categorical class prints its value's label (ADR-0048).
      label: c.label ?? (c.from === c.to ? format(c.from) : `${format(c.from)} – ${format(c.to)}`),
    })),
    {
      color: scale.noDataColor,
      label: $localize`:Legend entry of an image footer for the places without a value@@exports.image.noData:No data`,
    },
  ];
}

/**
 * Every line the footer says, in reading order: title, legend, the layers drawn over it, "computed" with its notes,
 * sources, the basemap's attribution (read from the map when it is drawn) and the disclaimer's short line. The legends
 * are one line each here; {@link layoutFooter} draws them as swatches and marks.
 */
export function footerLines(
  footer: ImageFooter,
  basemapAttribution = '',
  reducedTo = 1,
): FooterLine[] {
  const legend = legendEntries(footer);
  return [
    { style: 'title', text: footer.title },
    ...(legend.length > 0
      ? [
          {
            style: 'body' as const,
            text: `${$localize`:Start of the legend line in an image's footer@@exports.image.legend:Legend`}: ${legend.map((e) => e.label).join('; ')}`,
          },
        ]
      : []),
    ...(footer.layers ?? []).flatMap((layer) => {
      const labels = layer.marks.flatMap((m) => m.label ?? []).join('; ');
      return [
        { style: 'body' as const, text: labels ? `${layer.title}: ${labels}` : layer.title },
        ...smallLines(layer.notes),
      ];
    }),
    ...closingLines(footer, basemapAttribution, reducedTo),
  ];
}

function smallLines(texts: readonly string[] = []): FooterLine[] {
  return texts.map((text) => ({ style: 'small', text }));
}

/** The footer's lines under its legends. */
function closingLines(
  footer: ImageFooter,
  basemapAttribution: string,
  reducedTo: number,
): FooterLine[] {
  const lines: FooterLine[] = [];
  // The sensitivity note and money basis of the values (ADR-0048, ADR-0046), as under the map's legend.
  lines.push(
    ...[...(footer.scale?.notes ?? []), ...(footer.caveats ?? [])].map((text) => ({
      style: 'small' as const,
      text,
    })),
  );
  if (footer.computed) {
    lines.push({
      style: 'body',
      text: $localize`:Line of an image's footer when the values are computed from published values, not published by the source@@exports.image.computed:Computed from published values; the source does not publish these values.`,
    });
    lines.push(...footer.notes.map((text) => ({ style: 'small' as const, text })));
  }
  if (footer.attributions.length > 0) {
    const sources = footer.attributions.join('; ');
    lines.push({
      style: 'small',
      text: $localize`:Sources line of an image's footer, followed by each source's attribution@@exports.image.sources:Sources: ${sources}:sources:`,
    });
  }
  const basemap = basemapAttribution.replace(/\s+/g, ' ').trim();
  if (basemap) {
    lines.push({
      style: 'small',
      text: $localize`:Map credits line of an image's footer, followed by the basemap's attribution@@exports.image.basemap:Map: ${basemap}:basemap:`,
    });
  }
  if (reducedTo < 1) {
    const percent = formatNumber(Math.max(1, Math.round(reducedTo * 100)));
    const max = formatNumber(MAX_IMAGE_HEIGHT);
    lines.push({
      style: 'small',
      text: $localize`:Line of an image's footer when a tall image was made smaller to stay within a height limit; PERCENT is its size compared with the full one, MAX the most pixels high@@exports.image.reduced:This image was reduced to ${percent}:percent: % of its full size so that it is at most ${max}:max: pixels high; nothing was cut.`,
    });
  }
  lines.push({ style: 'small', text: footer.disclaimer });
  return lines;
}

/** An entry of a legend's rows: what stands before its label. */
type LegendItem =
  | { readonly color: string; readonly label: string }
  | { readonly mark: MapMark; readonly label: string };

/**
 * Places the footer in a `width`-pixel strip: text wrapped to the width, the legends as swatches and marks with labels
 * (rows wrap), and the height the strip needs. Pure; the component draws the items on a canvas.
 */
export function layoutFooter(
  footer: ImageFooter,
  width: number,
  measure: MeasureText,
  basemapAttribution = '',
  reducedTo = 1,
): FooterLayout {
  const m = FOOTER_METRICS;
  const inner = Math.max(40, width - 2 * m.padding);
  const items: FooterItem[] = [];
  let y = m.padding;
  const text = (line: FooterLine): void => {
    for (const part of wrapText(line.text, inner, (t) => measure(t, line.style))) {
      items.push({ kind: 'text', x: m.padding, y, text: part, style: line.style });
      y += m[line.style].line;
    }
    y += m.blockGap;
  };
  const rows = (entries: readonly LegendItem[]): void => {
    let x = m.padding;
    let rowHeight = 0;
    for (const entry of entries) {
      const side = 'mark' in entry ? MARK_SIDE : m.swatch;
      const line = Math.max(side, m.body.line);
      const label = wrapText(entry.label, inner - side - m.swatchGap, (t) => measure(t, 'body'));
      const itemWidth =
        side + m.swatchGap + Math.max(0, ...label.map((part) => measure(part, 'body')));
      if (x > m.padding && x + itemWidth > m.padding + inner) {
        x = m.padding;
        y += rowHeight + 2;
        rowHeight = 0;
      }
      const top = y + (line - side) / 2;
      items.push(
        'mark' in entry
          ? { kind: 'mark', x, y: top, mark: entry.mark }
          : { kind: 'swatch', x, y: top, size: side, color: entry.color },
      );
      label.forEach((part, i) =>
        items.push({
          kind: 'text',
          x: x + side + m.swatchGap,
          y: y + (line - m.body.line) / 2 + i * m.body.line,
          text: part,
          style: 'body',
        }),
      );
      rowHeight = Math.max(rowHeight, line, label.length * m.body.line);
      x += itemWidth + m.itemGap;
    }
    y += rowHeight + m.blockGap;
  };
  text({ style: 'title', text: footer.title });
  if (footer.scale) {
    rows(legendEntries(footer));
  }
  // Layers of one mark and nothing to add stand side by side; the others have a line for their name.
  const layers = footer.layers ?? [];
  const plain = layers.filter(isPlain);
  if (plain.length > 0) {
    rows(plain.map((layer) => ({ mark: layer.marks[0], label: layer.title })));
  }
  for (const layer of layers.filter((l) => !isPlain(l))) {
    text({ style: 'body', text: layer.title });
    if (layer.marks.length > 0 || layer.notes?.length) {
      y -= m.blockGap;
    }
    if (layer.marks.length > 0) {
      rows(layer.marks.map((mark) => ({ mark, label: mark.label ?? layer.title })));
    }
    smallLines(layer.notes).forEach(text);
  }
  closingLines(footer, basemapAttribution, reducedTo).forEach(text);
  return { height: Math.ceil(y - m.blockGap + m.padding), items };
}

function isPlain(layer: FooterLayer): boolean {
  return layer.marks.length === 1 && !layer.marks[0].label && !layer.notes?.length;
}

/** A map or chart drawn once: a PNG data URL, its size on screen and, for a map, the credits the map shows. */
export interface ImageSnapshot {
  readonly dataUrl: string;
  /** Size in CSS pixels; the picture itself may have more pixels (a pixel ratio above 1). */
  readonly width: number;
  readonly height: number;
  /** The basemap's attribution as the map shows it (the footer repeats it). */
  readonly attribution?: string;
}

/** What a map or chart component offers `lx-image-export`: a way to draw itself. */
export interface ImageTarget {
  exportImage(): Promise<ImageSnapshot>;
}

export function isImageTarget(value: unknown): value is ImageTarget {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { exportImage?: unknown }).exportImage === 'function'
  );
}

/** The part of an ECharts instance a snapshot needs. */
export interface ChartCanvas {
  getDataURL(options: { type: 'png'; pixelRatio: number; backgroundColor: string }): string;
  getWidth(): number;
  getHeight(): number;
}

/** Pixel ratio of a chart's PNG: sharp enough to read when pasted into a document. */
export const CHART_PIXEL_RATIO = 2;

/**
 * Draws an ECharts instance as a snapshot on the theme's chart surface (white, or #191919 in dark mode, as on the
 * page); throws when the chart is not drawn yet.
 */
export function chartSnapshot(
  chart: ChartCanvas | null | undefined,
  theme: ColorTheme = 'light',
): ImageSnapshot {
  if (!chart) {
    throw new Error('The chart is not drawn yet.');
  }
  return {
    dataUrl: chart.getDataURL({
      type: 'png',
      pixelRatio: CHART_PIXEL_RATIO,
      backgroundColor: chartInk(theme).surface,
    }),
    width: chart.getWidth(),
    height: chart.getHeight(),
  };
}
