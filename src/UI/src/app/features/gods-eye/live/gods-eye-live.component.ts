import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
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
  windowText,
} from '../../../shared/live/live-summary';
import { MAP_INK } from '../../../core/theme/palette';
import { MapMarkerComponent } from '../../../shared/map/map-marker/map-marker.component';
import { LayerShortcuts } from '../finder/layer-shortcuts.service';
import { LIVE_LAYER_PREFIX } from '../gods-eye-live-layers.service';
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
 * The "Live" section of God's Eye's layer panel (ADR-0050): one switch per live layer of the catalog (all off by
 * default), and for each layer on its chip "Live · not checked by Clar" with the source, its licence link and
 * "updated HH:MM (n s ago)", its state in words, its events in the window and in view, Resume after the idle pause and
 * Start when the browser asks to save data; and the "Live summary" button (key L on the map). History | Now and the
 * window (1 h / 24 h / 7 d) are in the timeline bar (`lx-gods-eye-timeline`, wave B, ADR-0074); this section says
 * when History pauses the layers. The page owns the link and the map; the polling is the page's `LiveLayerService`.
 */
@Component({
  selector: 'lx-gods-eye-live',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatSlideToggle, IconComponent, MapMarkerComponent, NewTabLinkComponent],
  templateUrl: './gods-eye-live.component.html',
  styleUrl: './gods-eye-live.component.scss',
})
export class GodsEyeLiveComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly shortcuts = inject(LayerShortcuts);
  protected readonly live = inject(LiveLayerService);

  /** The country's live layers, in catalog order. */
  readonly layers = input.required<readonly LiveLayerInfo[]>();
  readonly mode = input.required<LiveMode>();
  /** The last summary asked for, shown under its button (the page's polite region reads it). */
  readonly summaryText = input('');

  /** Each drawn layer's features in the map view, by map layer id (`GodsEyeViewport.countsInView`; wave A). */
  readonly countsInView = input<ReadonlyMap<string, number | null>>(new Map());

  readonly toggled = output<{ readonly id: string; readonly on: boolean }>();

  protected switchLive(id: string, on: boolean): void {
    this.shortcuts.switched(`live:${id}`, on);
    this.toggled.emit({ id, on });
  }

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

  protected readonly windowText = windowText;
  protected readonly unknownKindText = unknownKindText;
  /** The picture of live feeds together; each layer has its events' own (`LiveFeedAdapter.icon`). */
  protected readonly liveIcon = LIVE_LAYER_ICON;
  /** The colour the map draws live rings in. */
  protected readonly liveInk = MAP_INK.line;

  /** A live layer on: its events in the map view ("3 earthquakes in view"); null while there is nothing to say. */
  protected inView(view: LiveLayerView): string | null {
    const n = this.countsInView().get(LIVE_LAYER_PREFIX + view.info.id);
    if (n === undefined || n === null) {
      return null;
    }
    const count = view.adapter.count(n);
    return $localize`:A live layer's events in the map view, counted in the browser@@layerGroups.live.inView:${count}:count: in view`;
  }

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
}
