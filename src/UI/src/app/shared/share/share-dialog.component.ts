import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Clipboard } from '@angular/cdk/clipboard';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { formatPeriod, formatValue } from '../../core/i18n/format';
import { nameWithLevel } from '../../core/i18n/text';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { valueFlag } from '../analytics/flags';
import { CopyLinkComponent } from '../ui/copy-link/copy-link.component';
import { IconComponent } from '../ui/icon/icon.component';
import { ViewStateComponent } from '../ui/view-state/view-state.component';
import { pageUrl } from '../url/embed';
import { pickCardMetrics, trendPicks } from './share-card-data';
import { shareRows } from './share-rows';
import {
  CARD_SIZE,
  CardContext,
  CardValue,
  drawShareCard,
  layoutShareCard,
  ShareCardModel,
} from './share-card';
import { chartEmbedSnippet } from './share-embed';
import { PlaceNames } from '../geography/place-names';

/** A no-break space: appended in turn so a live region says the same message again. */
const NBSP = String.fromCharCode(160);

/** What the place page hands the dialog. */
export interface ShareDialogData {
  readonly placeId: string;
}

/** Whether this browser can hand image files to the system's share sheet. */
export function canShareFiles(nav: Navigator = navigator): boolean {
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') {
    return false;
  }
  try {
    return nav.canShare({ files: [new File([], 'card.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/**
 * The share dialog (UX wave 7, ADR-0080): a card image of the place drawn on a canvas in the browser (preview,
 * "Download PNG", the system's share sheet when the browser has one), the page's link, and the `<iframe>` code of the
 * place's trend chart (`/embed/chart`). A CDK dialog: modal, focus kept inside and returned, Escape closes it.
 */
@Component({
  selector: 'lx-share-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CopyLinkComponent, IconComponent, MatButton, MatIconButton, ViewStateComponent],
  templateUrl: './share-dialog.component.html',
  styleUrl: './share-dialog.component.scss',
})
export class ShareDialogComponent {
  private readonly data = inject<ShareDialogData>(DIALOG_DATA);
  private readonly dialog = inject<DialogRef<unknown>>(DialogRef);
  private readonly document = inject(DOCUMENT);
  private readonly config = inject(APP_CONFIG);
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly places = inject(PlaceStore);
  private readonly clipboard = inject(Clipboard);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly size = CARD_SIZE;
  protected readonly shareFiles = canShareFiles();
  /** What the live region says after an action. */
  protected readonly said = signal('');
  private again = false;

  private readonly entity = computed(() =>
    this.geography.entity(this.geography.currentId(this.data.placeId)),
  );
  protected readonly file = rxResource({
    params: () => {
      const e = this.entity();
      return e ? { level: e.level, id: e.id } : undefined;
    },
    stream: ({ params }) => this.places.place(params.level, params.id),
  });

  private readonly rows = computed(() => {
    const file = valueOf(this.file);
    return file ? shareRows(file, this.catalog.datasets()) : [];
  });
  private readonly picks = computed(() =>
    pickCardMetrics(this.rows(), this.catalog.featured()?.kpis ?? []),
  );
  private readonly trends = computed(() => trendPicks(this.picks()));

  /** The place's page address, absolute. */
  protected readonly address = computed(() => {
    const id = this.entity()?.id ?? this.data.placeId;
    return pageUrl(this.document.baseURI, `places/${encodeURIComponent(id)}`);
  });

  /** What the card says, from the place file; null while it loads or when no value qualifies. */
  protected readonly model = computed<ShareCardModel | null>(() => {
    const entity = this.entity();
    const picks = this.picks();
    if (!entity || picks.length === 0) {
      return null;
    }
    const parent = this.geography.entity(entity.parentId);
    const level = this.catalog.levelName(entity.level);
    const subtitle = parent
      ? $localize`:Second line of the share card; level is the place's level name, parent the name of the place it lies in@@shareCard.card.subtitle:${level}:level: in ${nameWithLevel(parent.name, parent.parentId ? this.catalog.levelName(parent.level) : undefined)}:parent:`
      : level;
    const sources = new Map<string, string>();
    const values: CardValue[] = picks.map((p) => {
      const sourceInfos = this.catalog.sources(p.row.dataset.sourceIds);
      for (const s of sourceInfos) {
        sources.set(s.id, `${s.name} (${s.licence.name})`);
      }
      const flag = valueFlag(p.row.dataset, p.latest.flag)?.label;
      const period = formatPeriod(p.latest.period);
      return {
        label: p.label,
        value: formatValue(p.latest.value, p.row.indicator.unit, p.row.indicator.decimals),
        period: flag ? `${period} (${flag})` : period,
        source: sourceInfos.map((s) => s.name).join(', '),
      };
    });
    const list = [...sources.values()].join('; ');
    return {
      siteName: this.config.appName,
      title: entity.name,
      subtitle,
      values,
      credits: $localize`:Sources line of the share card; list is the sources with their licences@@shareCard.card.sources:Sources: ${list}:list:. Not affiliated with the data publishers.`,
      address: this.address(),
    };
  });

  /** The card in words, for the canvas (an image has no text of its own). */
  protected readonly cardLabel = computed(() => {
    const m = this.model();
    return m
      ? [
          m.title,
          m.subtitle,
          ...m.values.map((v) => `${v.label}: ${v.value}, ${v.period}, ${v.source}`),
        ].join('. ')
      : '';
  });

  protected readonly loading = computed(() => this.file.isLoading());
  protected readonly failed = computed(() => !!this.file.error());
  protected readonly empty = computed(
    () => !this.loading() && !this.failed() && this.model() === null,
  );

  protected readonly chosen = signal(0);
  protected readonly trendOptions = computed(() =>
    this.trends().map((p, i) => ({ index: i, name: p.row.indicator.name })),
  );
  private readonly chosenPick = computed(
    () => this.trends()[Math.min(this.chosen(), this.trends().length - 1)] ?? null,
  );
  protected readonly snippet = computed(() => {
    const pick = this.chosenPick();
    const entity = this.entity();
    if (!pick || !entity) {
      return '';
    }
    const indicator = pick.row.indicator.name;
    const place = this.placeNames.name(entity.id);
    const title = $localize`:Accessible name of the framed trend chart in the embed code; indicator and place are names@@shareCard.embed.frameTitle:${indicator}:indicator: in ${place}:place:, a chart from ${this.config.appName}:app:`;
    return chartEmbedSnippet(
      this.document.baseURI,
      { place: entity.id, dataset: pick.row.dataset.id, indicator: pick.row.indicator.id },
      title,
    );
  });

  constructor() {
    effect(() => {
      const canvas = this.canvas()?.nativeElement;
      const model = this.model();
      if (canvas && model) {
        this.draw(canvas, model);
      }
    });
  }

  private draw(canvas: HTMLCanvasElement, model: ShareCardModel): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    const family =
      getComputedStyle(this.document.documentElement).getPropertyValue('--lx-font').trim() ||
      'sans-serif';
    const pieces = layoutShareCard(
      model,
      (text, font) => {
        ctx.font = font;
        return ctx.measureText(text).width;
      },
      family,
    );
    drawShareCard(ctx as CardContext, pieces);
  }

  protected close(): void {
    this.dialog.close();
  }

  private say(text: string): void {
    this.again = !this.again;
    this.said.set(this.again ? text : text + NBSP);
  }

  private blob(): Promise<Blob | null> {
    const canvas = this.canvas()?.nativeElement;
    return new Promise((resolve) => (canvas ? canvas.toBlob(resolve, 'image/png') : resolve(null)));
  }

  protected async download(): Promise<void> {
    const blob = await this.blob();
    if (!blob) {
      this.say(
        $localize`:Said when the share card image could not be made@@shareCard.said.noImage:The image could not be made.`,
      );
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = this.document.createElement('a');
    a.href = url;
    a.download = `${this.entity()?.id ?? this.data.placeId}-card.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.say(
      $localize`:Said after the share card image was downloaded@@shareCard.said.downloaded:Image downloaded.`,
    );
  }

  protected async shareImage(): Promise<void> {
    const blob = await this.blob();
    const name = this.placeNames.name(this.entity()?.id ?? this.data.placeId);
    if (!blob) {
      return;
    }
    const file = new File([blob], `${this.entity()?.id ?? this.data.placeId}-card.png`, {
      type: 'image/png',
    });
    try {
      await navigator.share({ files: [file], title: name, url: this.address() });
    } catch (error) {
      // The reader closing the share sheet is not an error.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this.say(
          $localize`:Said when the system share sheet failed@@shareCard.said.shareFailed:Sharing did not work. Download the image instead.`,
        );
      }
    }
  }

  protected copyEmbed(): void {
    const ok = this.clipboard.copy(this.snippet());
    const text = ok
      ? $localize`:Said and shown after the embed code was copied@@shareCard.said.embedCopied:Embed code copied`
      : $localize`:Said and shown when the embed code could not be copied; the code is in the box above@@shareCard.said.embedNotCopied:The code could not be copied. Select it in the box and copy it by hand.`;
    this.say(text);
    this.snackBar.open(text, undefined, { duration: 3000, politeness: 'off' });
  }

  protected pick(event: Event): void {
    this.chosen.set(Number((event.target as HTMLSelectElement).value));
  }
}
