import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { LiveLayerInfo, SourceInfo } from '../../../interfaces/catalog';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { LiveLayerService, LiveLayerView } from '../../../shared/live/live-layer.service';
import { LiveFeedAdapter } from '../../../shared/live/live-feed-adapter';
import { liveFeedAdapter } from '../../../shared/live/live-feed-adapters';
import { LiveState } from '../../../shared/live/live-state';
import { LIVE_LAYER_ICON } from '../../../shared/indicators/data-icons';
import {
  stateText,
  unknownKindText,
  updatedText,
  windowLabel,
  windowText,
} from '../../../shared/live/live-summary';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../../shared/ui/new-tab-link/new-tab-link.component';

/** Whether the map shows the latest published period with live layers running, or history. */
export type LiveMode = 'now' | 'history';

/** One live layer as the panel lists it: off, or on with its chip; or, of a feed kind this build cannot read, a message. */
interface LiveEntry {
  readonly info: LiveLayerInfo;
  /** Null for a feed kind this build cannot read: no switch, never fetched or drawn. */
  readonly adapter: LiveFeedAdapter | null;
  readonly view: LiveLayerView | null;
  readonly sources: readonly SourceInfo[];
}

/**
 * The "Live" section of God's Eye's layer panel (ADR-0050): the History | Now switch, one switch per live layer of the
 * catalog (all off by default), and for each layer on its chip "Live · not checked by Locatrix" with the source, its
 * licence link and "updated HH:MM (n s ago)", its state in words, the window (1 h / 24 h / 7 d), Resume after the idle
 * pause and Start when the browser asks to save data; and the "Live summary" button (key L on the map). The page owns
 * the link and the map; the polling is the page's `LiveLayerService`.
 */
@Component({
  selector: 'lx-gods-eye-live',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatButtonToggleModule, MatSlideToggle, IconComponent, NewTabLinkComponent],
  templateUrl: './gods-eye-live.component.html',
  styleUrl: './gods-eye-live.component.scss',
})
export class GodsEyeLiveComponent {
  private readonly catalog = inject(CatalogStore);
  protected readonly live = inject(LiveLayerService);

  /** The country's live layers, in catalog order. */
  readonly layers = input.required<readonly LiveLayerInfo[]>();
  readonly mode = input.required<LiveMode>();
  /** "2024": the latest published period of the fill, shown under Now; null without a fill. */
  readonly latestPeriod = input<string | null>(null);
  /** The last summary asked for, shown under its button (the page's polite region reads it). */
  readonly summaryText = input('');

  readonly toggled = output<{ readonly id: string; readonly on: boolean }>();
  readonly windowChange = output<string>();
  readonly modeChange = output<LiveMode>();
  readonly summary = output<void>();

  protected readonly entries = computed<readonly LiveEntry[]>(() => {
    const views = this.live.views();
    return this.layers().map((info) => ({
      info,
      adapter: liveFeedAdapter(info.feed),
      view: views.find((v) => v.info.id === info.id) ?? null,
      sources: this.catalog.sources(info.sourceIds),
    }));
  });
  protected readonly anyOn = computed(() => this.entries().some((e) => e.view));

  protected readonly windowLabel = windowLabel;
  protected readonly windowText = windowText;
  protected readonly unknownKindText = unknownKindText;
  /** A sensor feed's picture next to each live layer's name (UX wave 2). */
  protected readonly liveIcon = LIVE_LAYER_ICON;

  protected state(view: LiveLayerView): LiveState {
    return this.live.stateOf(view);
  }

  protected stateLine(view: LiveLayerView): string {
    return stateText(view.info.title, this.state(view), this.live.pause());
  }

  protected updated(view: LiveLayerView): string | null {
    return view.lastSuccess === null ? null : updatedText(view.lastSuccess, this.live.now());
  }

  /** Accessible name of a layer's chip. */
  protected chipLabel(title: string): string {
    return $localize`:Accessible name of the chip of a live layer@@live.chip.label:${title}:layer:, live source`;
  }

  /** Accessible name of a layer's window choice. */
  protected windowsLabel(title: string): string {
    return $localize`:Accessible name of the time window choice of a live layer@@live.window.label:Time window of ${title}:layer:`;
  }
}
