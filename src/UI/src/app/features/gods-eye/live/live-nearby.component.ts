import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { LiveLayerService } from '../../../shared/live/live-layer.service';
import { eventsNear, NEAR_KM } from '../../../shared/live/live-near';
import { whenText } from '../../../shared/live/live-summary';
import { PointsAtDirective } from '../../../shared/map/map-pointing';
import { LIVE_LAYER_PREFIX } from '../gods-eye-live-layers.service';
import { formatNumber } from '../../../core/i18n/format';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../../shared/ui/new-tab-link/new-tab-link.component';

/**
 * "Around here now" in God's Eye's dossier (ADR-0050): the events of each switched-on live layer within 100 km of the
 * selected place, in the layer's window, with the chip "Live · not checked by Clar" and its source. Shown only
 * while a live layer is on; never part of the place's values, files or CSV.
 */
@Component({
  selector: 'lx-live-nearby',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, NewTabLinkComponent, PointsAtDirective],
  template: `
    @for (g of groups(); track g.id) {
      <section class="nearby" [attr.aria-label]="heading(g.title)">
        <h3 i18n="Heading in a place's details, live events near it@@live.nearby.heading">
          Around here now
        </h3>
        <p class="badge">
          <lx-icon name="schedule" [size]="16" />
          <span i18n="Badge of every live layer (ADR-0050)@@live.chip.badge"
            >Live · not checked by Clar</span
          >
        </p>
        <p class="lx-muted">
          <lx-icon class="kind" [name]="g.adapter.icon" [size]="16" /> {{ g.title }} ·
          @for (s of g.sources; track s.id) {
            <a lxNewTab [href]="s.url">{{ s.name }}</a>
          }
        </p>
        @if (g.events === null) {
          <p
            class="lx-muted"
            i18n="Live events near a place, before the feed answered@@live.nearby.loading"
          >
            Waiting for the live feed…
          </p>
        } @else if (g.events.length === 0) {
          <p class="lx-muted">{{ g.adapter.nearbyNone(nearKm, g.window) }}</p>
        } @else {
          <ul>
            @for (n of g.events; track n.event.id) {
              <li [lxPointsAt]="{ layerId: g.mapLayerId, featureId: n.event.id }">
                <strong>{{ g.adapter.nearbyLead(n.event) }}</strong>
                {{ g.adapter.nearbyDetail(n.event) }} · {{ when(n.event.time) }} ·
                {{ n.event.place }}
                <span class="lx-muted">({{ distance(n.km) }})</span>
              </li>
            }
          </ul>
        }
      </section>
    }
  `,
  styles: `
    /* No live layer on: no flex item, no empty gap in the place dossier. */
    :host:empty {
      display: none;
    }
    .nearby {
      margin: 8px 0;
      font-size: var(--lx-fs-md);
    }
    h3 {
      margin: 0 0 4px;
      font-size: var(--lx-fs-base);
    }
    p {
      margin: 0 0 2px;
    }
    .badge {
      display: flex;
      align-items: center;
      gap: 4px;
      font-weight: 600;
      font-size: var(--lx-fs-sm);
    }
    .kind {
      vertical-align: text-bottom;
    }
    li.lx-pointed {
      background: var(--lx-accent-soft);
    }
    ul {
      margin: 4px 0 0;
      padding-left: 18px;
    }
  `,
})
export class LiveNearbyComponent {
  private readonly live = inject(LiveLayerService);
  private readonly catalog = inject(CatalogStore);

  /** The selected place's [west, south, east, north]; null while unknown. */
  readonly box = input<readonly [number, number, number, number] | null>(null);

  protected readonly groups = computed(() => {
    const box = this.box();
    if (!box) {
      return [];
    }
    return this.live.views().map((v) => ({
      id: v.info.id,
      mapLayerId: LIVE_LAYER_PREFIX + v.info.id,
      title: v.info.title,
      adapter: v.adapter,
      window: v.window,
      sources: this.catalog.sources(v.info.sourceIds),
      events: v.events === null ? null : eventsNear(v.events, box),
    }));
  });

  /** The radius of "Around here now"; the words ("No earthquakes within 100 km…") are the layer's adapter's. */
  protected readonly nearKm = NEAR_KM;

  protected when(time: number): string {
    return whenText(time, this.live.now());
  }

  protected heading(title: string): string {
    return $localize`:Accessible name of the live events near a place, with the layer's title@@live.nearby.label:Around here now: ${title}:layer:`;
  }

  /** "12 km away" or "inside" (the place's box). */
  protected distance(km: number): string {
    if (km === 0) {
      return $localize`:A live event inside the bounding box of the selected place@@live.nearby.inside:inside the rectangle around the place`;
    }
    const n = formatNumber(km);
    return $localize`:Distance of a live event from the selected place@@live.nearby.away:${n}:km: km away`;
  }
}
