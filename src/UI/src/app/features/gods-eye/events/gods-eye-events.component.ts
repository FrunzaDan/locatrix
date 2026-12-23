import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { formatDate, formatNumber, formatUtcDate } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { FreshnessStore } from '../../../core/stores/freshness-store.service';
import { recentChanges, RecentChange } from '../../../core/stores/whats-new';
import { SourceInfo } from '../../../interfaces/catalog';
import { MapFeatureRef } from '../../../shared/map/choropleth-map/map-types';
import { PointsAtDirective } from '../../../shared/map/map-pointing';
import { clockText } from '../../../shared/live/live-summary';
import { datasetLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeLiveLayers, LIVE_LAYER_PREFIX } from '../gods-eye-live-layers.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyeSelection } from '../gods-eye-selection.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import {
  EVENTS_PAGE,
  FeedEvent,
  liveEvents,
  newestFirst,
  overlayEvents,
  shownEvents,
  tiledDated,
} from './events';

/** Data updates listed: the most recent changes of the changelog. */
const UPDATES_LIMIT = 10;
/** Half-width in degrees of the box the camera frames around a live event (about 5 km): a camera choice, not a value. */
const FLY_HALF_BOX = 0.05;

/** A data update as the list shows it: the dataset's page when it has one. */
interface UpdateRow {
  readonly key: string;
  readonly title: string;
  readonly what: string;
  readonly date: string;
  readonly link: readonly string[] | null;
}

/**
 * Wave B (ADR-0074), agent B4: the "Events" tab of the view summary, gods-eye-view's ops-room ticker as a list. Newest
 * first, in the view: the live layers' events (the feed's own times), the dated features of the overlays on, shown by
 * year, and, apart, the latest data updates of the changelog. Counted and listed in the browser from files and feeds
 * already loaded; a dated layer drawn from tiles is said "not listed (map tiles)". It follows the camera without
 * being announced (no live region). The changelog is fetched when this tab first opens.
 */
@Component({
  selector: 'lx-gods-eye-events',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, PointsAtDirective, RouterLink, SourceChipComponent],
  templateUrl: './gods-eye-events.component.html',
  styleUrl: './gods-eye-events.component.scss',
})
export class GodsEyeEventsComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly freshness = inject(FreshnessStore);
  private readonly viewport = inject(GodsEyeViewport);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly live = inject(GodsEyeLiveLayers);
  private readonly selection = inject(GodsEyeSelection);
  private readonly camera = inject(GodsEyeCamera);
  private readonly panels = inject(GodsEyePanels);

  /** Rows listed; "Show more" adds a page. */
  protected readonly limit = signal(EVENTS_PAGE);

  /** Every event in view, newest first. */
  private readonly events = computed<FeedEvent[]>(() => {
    const view = this.viewport.box();
    if (!view) {
      return [];
    }
    const live = this.live.service.views().flatMap((v) =>
      v.events
        ? [
            {
              id: v.info.id,
              title: v.info.title,
              icon: v.adapter.icon,
              events: v.events,
              what: (values: Readonly<Record<string, unknown>>) => v.adapter.what(values),
              name: v.adapter.name.bind(v.adapter),
            },
          ]
        : [],
    );
    const dated = this.datedOverlays().flatMap((o) =>
      overlayEvents(
        {
          info: o.info,
          collection: typeof o.state === 'object' ? o.state : null,
          year: o.year,
          hidden: o.hidden,
        },
        view,
      ),
    );
    return newestFirst([...liveEvents(live, view), ...dated]);
  });

  /** Overlays on that are shown by date. */
  private readonly datedOverlays = computed(() =>
    this.overlays.overlayEntries().filter((e) => e.active && e.info.time),
  );

  protected readonly shown = computed(() => shownEvents(this.events(), this.limit()));
  /** Whether the camera's box is known (else there is nothing to count against). */
  protected readonly hasView = computed(() => this.viewport.box() !== null);
  /** Dated layers on, drawn from tiles: not listed. */
  protected readonly tiled = computed(() => tiledDated(this.datedOverlays()));
  protected readonly anyLive = computed(() => this.live.service.views().length > 0);
  protected readonly anyDated = computed(() => this.datedOverlays().some((o) => !o.fromTiles));

  /** The sources of the layers that have rows listed, one chip each. */
  protected readonly layerSources = computed(() => {
    const titles = new Set(this.shown().rows.map((r) => r.layerTitle));
    const rows: { title: string; sources: SourceInfo[] }[] = [];
    for (const v of this.live.service.views()) {
      if (titles.has(v.info.title)) {
        rows.push({ title: v.info.title, sources: this.catalog.sources(v.info.sourceIds) });
      }
    }
    for (const o of this.datedOverlays()) {
      if (titles.has(o.info.title)) {
        rows.push({ title: o.info.title, sources: this.catalog.sources(o.info.sourceIds) });
      }
    }
    return rows;
  });

  // ── Data updates: from changelog.json, not filtered by the view ──
  protected readonly updates = computed<UpdateRow[] | null>(() => {
    if (!this.freshness.changelogSettled()) {
      return null;
    }
    const changelog = this.freshness.changelog();
    if (!changelog?.entries.length) {
      return [];
    }
    return recentChanges(
      this.catalog.datasets(),
      this.catalog.overlays(),
      changelog,
      UPDATES_LIMIT,
    ).map((c) => this.updateRow(c));
  });

  constructor() {
    this.freshness.loadChangelog();
  }

  protected showMore(): void {
    this.limit.update((n) => n + EVENTS_PAGE);
  }

  protected formatCount(n: number): string {
    return formatNumber(n);
  }

  /** "14:02" for a live event (with its date when it is not today); a dated feature's date as published. */
  protected timeText(e: FeedEvent): string {
    if (e.instant) {
      const clock = clockText(e.time);
      const sameDay = new Date(e.time).toDateString() === new Date().toDateString();
      return sameDay ? clock : `${formatDate(new Date(e.time).toISOString())} ${clock}`;
    }
    const text = e.dateText ?? '';
    // A date without a time is a calendar day (parsed as UTC midnight): written in UTC, never a day early.
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return formatUtcDate(text);
    }
    return /^\d{4}-\d{2}-\d{2}/.test(text) ? formatDate(text) : text;
  }

  /** The event's point on the map. */
  protected mapRef(e: FeedEvent): MapFeatureRef {
    const layerId = e.kind === 'live' ? LIVE_LAYER_PREFIX + e.layerId : e.layerId;
    return { layerId, featureId: e.featureId };
  }

  /** A click: a feature of an overlay opens its card; a live event has none, the camera frames it instead. */
  protected select(e: FeedEvent): void {
    if (e.kind === 'overlay') {
      this.selection.selectFeature({ layerId: e.layerId, featureId: e.featureId });
      return;
    }
    this.camera
      .map()
      ?.fitBox(
        [e.lng - FLY_HALF_BOX, e.lat - FLY_HALF_BOX, e.lng + FLY_HALF_BOX, e.lat + FLY_HALF_BOX],
        this.panels.fitPadding(),
      );
  }

  private updateRow(c: RecentChange): UpdateRow {
    const what =
      c.change === 'added'
        ? $localize`:An event of the feed, a dataset or layer was added to the data@@events.update.added:added`
        : c.change === 'changed'
          ? $localize`:An event of the feed, a dataset or layer got a new version@@events.update.changed:new version`
          : c.change === 'removed'
            ? $localize`:An event of the feed, a dataset or layer was removed from the data@@events.update.removed:removed`
            : $localize`:An event of the feed, a dataset or layer published on this date@@events.update.current:published`;
    return {
      key: `${c.kind}/${c.id}`,
      title: c.title,
      what,
      date: formatUtcDate(c.date), // a changelog day (yyyy-MM-dd), as the dashboard writes it
      link: c.kind === 'dataset' && c.listed ? datasetLink(c.id).commands : null,
    };
  }
}
