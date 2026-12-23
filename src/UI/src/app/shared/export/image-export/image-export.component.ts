import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { CardLayout, CardSpark, layoutCard, readCard } from '../card-image';
import {
  FOOTER_METRICS,
  FooterStyle,
  footerLines,
  ImageFooter,
  fitScale,
  ImageTarget,
  isImageTarget,
  layoutFooter,
} from '../image-credits';
import { ChartInk, chartInk, FONT_FAMILY, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { drawMark, markIconsReady } from '../../map/choropleth-map/marker-canvas';
import { IconComponent } from '../../ui/icon/icon.component';
import { IconName } from '../../../core/config/icons.constants';

/** How long the button shows its check mark after a download. */
export const DONE_MS = 2000;

/** Pixel ratio of a drawn place card (maps and charts bring their own). */
const CARD_PIXEL_RATIO = 2;

/** What goes above the footer: its size in CSS pixels and how to paint it (the context is scaled to CSS pixels). */
interface ImageBody {
  readonly width: number;
  readonly height: number;
  /** Pixels per CSS pixel of the picture. */
  readonly scale: number;
  readonly attribution: string;
  paint(ctx: CanvasRenderingContext2D): void;
}

/**
 * "Download image" (wave 11, agent E; roadmap D7): a PNG of a map, a chart or a place page's category card, with a
 * footer drawn under it (owner, question 6): title, period, legend, "computed" when it applies, the sources'
 * attribution, the basemap's attribution and the disclaimer's short line. The map or chart draws itself
 * (`ImageTarget.exportImage`); the card is read from the page and drawn here (its sparklines are SVG). The layout
 * is pure (`shared/export/image-credits.ts`, `shared/export/card-image.ts`); this component only draws it on a canvas. When the
 * browser refuses to read the map's canvas (a basemap that sends no CORS headers) a notice says so. The button answers
 * in the frame of the click: a turning icon while the image is made, then a check mark for two seconds.
 */
@Component({
  selector: 'lx-image-export',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatIconButton, MatTooltip, IconComponent],
  templateUrl: './image-export.component.html',
  // No flex item, no gap while there is nothing to export.
  styles: ':host:empty { display: none; } .export.done lx-icon { color: var(--lx-accent); }',
  host: {
    '[attr.data-footer]': 'footerText()',
  },
})
export class ImageExportComponent {
  /** The map or chart component to draw (it offers `exportImage`), or the element of a card to draw. */
  readonly target = input<ImageTarget | HTMLElement | null | undefined>(null);
  /** What the footer says; null while there is nothing to export. */
  readonly footer = input<ImageFooter | null>(null);
  /** Why there is nothing to export, when the reader can do something about it: the disabled button's tooltip. */
  readonly disabledReason = input<string | null>(null);
  /** The file name without extension. */
  readonly fileName = input('image');
  /** `text` in a toolbar (God's Eye's over the map); `outlined` among a page's controls. */
  readonly appearance = input<'outlined' | 'text'>('outlined');
  /** Icon only, its words in a tooltip, where a row of controls has no room for them. */
  readonly compact = input(false);

  private readonly snackBar = inject(MatSnackBar);
  /** The theme drawn (D12): the picture's surface, inks and legend swatches follow the page's theme. */
  private readonly theme = inject(COLOR_THEME);

  protected readonly busy = signal(false);
  /** What the live region says; a trailing no-break space alternates so the same message is said again. */
  protected readonly said = signal('');
  private again = false;
  /** The map's own credits read at the last download; they join the footer text from then on. */
  private readonly basemap = signal('');

  /** True for a moment after a download: the icon is a check mark. */
  protected readonly done = signal(false);
  protected readonly icon = computed<IconName>(() =>
    this.busy() ? 'progress_activity' : this.done() ? 'check' : 'download',
  );
  private doneTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.doneTimer));
  }

  protected readonly disabled = computed(() => !this.target() || !this.footer() || this.busy());

  /** With a reason the disabled button keeps its focus and hover, so its tooltip and description can be reached. */
  protected readonly reason = computed(() =>
    this.disabled() && !this.busy() ? (this.disabledReason() ?? '') : '',
  );

  /** The footer's words, one line each: a hook for tests and the text the image carries. */
  protected readonly footerText = computed(() => {
    const footer = this.footer();
    return footer
      ? footerLines(footer, this.basemap())
          .map((l) => l.text)
          .join('\n')
      : null;
  });

  protected async download(): Promise<void> {
    const target = this.target();
    const footer = this.footer();
    if (!target || !footer || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.done.set(false);
    try {
      // Let the frame that shows the press and the turning icon paint before the heavy drawing starts.
      await nextPaint();
      const body = await this.bodyOf(target);
      this.basemap.set(body.attribution);
      const blob = await this.compose(body, footer);
      save(`${this.fileName()}.png`, blob);
      this.done.set(true);
      clearTimeout(this.doneTimer);
      this.doneTimer = setTimeout(() => this.done.set(false), DONE_MS);
      this.tell(
        $localize`:Message after an image was downloaded@@exports.image.done:Image downloaded`,
        3000,
      );
    } catch (error) {
      console.error('The image could not be made', error);
      this.tell(
        error instanceof Error && error.name === 'SecurityError'
          ? $localize`:Message when the browser refused to read the map's picture because the map's tiles or basemap do not allow it@@exports.image.tainted:The browser did not allow the image of the map to be saved, because a map layer does not permit it (CORS). Download the table instead.`
          : $localize`:Message when the image could not be made@@exports.image.failed:The image could not be made.`,
        8000,
      );
    } finally {
      this.busy.set(false);
    }
  }

  private tell(text: string, duration: number): void {
    this.again = !this.again;
    this.said.set(this.again ? text : `${text}\u00a0`);
    this.snackBar.open(text, undefined, { duration, politeness: 'off' });
  }

  private async bodyOf(target: ImageTarget | HTMLElement): Promise<ImageBody> {
    if (isImageTarget(target)) {
      const snapshot = await target.exportImage();
      const image = new Image();
      image.src = snapshot.dataUrl;
      await image.decode();
      return {
        width: snapshot.width,
        height: snapshot.height,
        scale: image.naturalWidth / snapshot.width,
        attribution: snapshot.attribution ?? '',
        paint: (ctx) => ctx.drawImage(image, 0, 0, snapshot.width, snapshot.height),
      };
    }
    const width = Math.max(360, Math.round(target.getBoundingClientRect().width));
    const layout = layoutCard(readCard(target), width, measurer());
    return {
      width,
      height: layout.height,
      scale: CARD_PIXEL_RATIO,
      attribution: '',
      paint: (ctx) => paintCard(ctx, layout, width, chartInk(this.theme())),
    };
  }

  /** The body and the footer under it on the theme's surface (white in light), as PNG data. */
  private async compose(body: ImageBody, footer: ImageFooter): Promise<Blob> {
    const theme = this.theme();
    const ink = chartInk(theme);
    const measure = measurer();
    await markIconsReady((footer.layers ?? []).flatMap((l) => l.marks));
    let layout = layoutFooter(footer, body.width, measure, body.attribution);
    // A tall image (a place card) is drawn smaller, whole, to stay within the height limit; the footer says so.
    let scale = fitScale(body.height + layout.height, body.scale);
    if (scale < body.scale) {
      layout = layoutFooter(footer, body.width, measure, body.attribution, scale / body.scale);
      scale = fitScale(body.height + layout.height, body.scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(body.width * scale);
    canvas.height = Math.round((body.height + layout.height) * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('The browser cannot draw a canvas.');
    }
    ctx.scale(scale, scale);
    ctx.fillStyle = ink.surface;
    ctx.fillRect(0, 0, body.width, body.height + layout.height);
    body.paint(ctx);
    ctx.translate(0, body.height);
    ctx.fillStyle = ink.surface;
    ctx.fillRect(0, 0, body.width, layout.height);
    ctx.fillStyle = ink.grid;
    ctx.fillRect(0, 0, body.width, 1);
    ctx.textBaseline = 'top';
    for (const item of layout.items) {
      if (item.kind === 'swatch') {
        ctx.fillStyle = themedColor(item.color, theme);
        ctx.fillRect(item.x, item.y, item.size, item.size);
        ctx.strokeStyle = ink.axis;
        ctx.lineWidth = 0.5;
        ctx.strokeRect(item.x, item.y, item.size, item.size);
      } else if (item.kind === 'mark') {
        drawMark(ctx, item.mark, item.x, item.y, theme);
      } else {
        ctx.font = fontOf(item.style, item.style === 'title');
        ctx.fillStyle = item.style === 'small' ? ink.secondary : ink.primary;
        ctx.textAlign = 'left';
        ctx.fillText(item.text, item.x, item.y + 2);
      }
    }
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The canvas gave no image.'))),
        'image/png',
      ),
    );
  }
}

/** Resolves after the next frame has painted (at once where there are no frames, as in tests). */
function nextPaint(): Promise<void> {
  return typeof requestAnimationFrame === 'function'
    ? new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
    : Promise.resolve();
}

function fontOf(style: FooterStyle, bold: boolean): string {
  return `${bold ? '600 ' : ''}${FOOTER_METRICS[style].size}px ${FONT_FAMILY}`;
}

/** Measures text in the footer's fonts on a scratch canvas. */
function measurer(): (text: string, style: FooterStyle) => number {
  const ctx = document.createElement('canvas').getContext('2d');
  return (text, style) => {
    if (!ctx) {
      return text.length * FOOTER_METRICS[style].size * 0.55;
    }
    ctx.font = fontOf(style, style === 'title');
    return ctx.measureText(text).width;
  };
}

function paintCard(
  ctx: CanvasRenderingContext2D,
  layout: CardLayout,
  width: number,
  ink: ChartInk,
): void {
  ctx.textBaseline = 'top';
  for (const item of layout.items) {
    if (item.kind === 'text') {
      ctx.font = fontOf(item.style, item.bold);
      ctx.fillStyle = item.style === 'small' ? ink.secondary : ink.primary;
      ctx.textAlign = item.align;
      ctx.fillText(item.text, item.x, item.y);
    } else if (item.kind === 'rule') {
      ctx.fillStyle = ink.grid;
      ctx.fillRect(item.x, item.y, Math.min(item.width, width), 1);
    } else {
      paintSpark(ctx, item.x, item.y, item.spark);
    }
  }
}

function paintSpark(ctx: CanvasRenderingContext2D, x: number, y: number, spark: CardSpark): void {
  ctx.strokeStyle = spark.color;
  ctx.fillStyle = spark.color;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const segment of spark.segments) {
    segment.forEach(([px, py], i) => {
      if (i === 0) {
        ctx.moveTo(x + px, y + py);
      } else {
        ctx.lineTo(x + px, y + py);
      }
    });
  }
  ctx.stroke();
  if (spark.last) {
    ctx.beginPath();
    ctx.arc(x + spark.last[0], y + spark.last[1], 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function save(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
