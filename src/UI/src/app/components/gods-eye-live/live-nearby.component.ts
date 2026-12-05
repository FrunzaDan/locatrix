import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CatalogStore } from '../../services/catalog-store.service';
import { LiveLayerService } from '../../services/live-layer.service';
import { eventsNear, NEAR_KM } from '../../utils/live-near';
import { depthText, magnitudeText, whenText, windowText } from '../../utils/live-summary';
import { formatNumber } from '../../utils/format';
import { IconComponent } from '../icon/icon.component';
import { NewTabLinkComponent } from '../new-tab-link/new-tab-link.component';

/**
 * "Around here now" in God's Eye's dossier (ADR-0050): the events of each switched-on live layer within 100 km of the
 * selected place, in the layer's window, with the chip "Live · not checked by Locatrix" and its source. Shown only
 * while a live layer is on; never part of the place's values, files or CSV.
 */
@Component({
  selector: 'lx-live-nearby',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, NewTabLinkComponent],
  template: `
    @for (g of groups(); track g.id) {
      <section class="nearby" [attr.aria-label]="heading(g.title)">
        <h3 i18n="Heading in a place's details, live events near it@@live.nearby.heading">
          Around here now
        </h3>
        <p class="badge">
          <lx-icon name="schedule" [size]="16" />
          <span i18n="Badge of every live layer (ADR-0050)@@live.chip.badge"
            >Live · not checked by Locatrix</span
          >
        </p>
        <p class="lx-muted">
          {{ g.title }} ·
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
          <p class="lx-muted">{{ none(g.window) }}</p>
        } @else {
          <ul>
            @for (n of g.events; track n.event.id) {
              <li>
                <strong>{{ magnitude(n.event.magnitude) }}</strong>
                {{ depth(n.event.depthKm) }} · {{ when(n.event.time) }} · {{ n.event.place }}
                <span class="lx-muted">({{ distance(n.km) }})</span>
              </li>
            }
          </ul>
        }
      </section>
    }
  `,
  styles: `
    .nearby {
      margin: 8px 0;
      font-size: 13px;
    }
    h3 {
      margin: 0 0 4px;
      font-size: 14px;
    }
    p {
      margin: 0 0 2px;
    }
    .badge {
      display: flex;
      align-items: center;
      gap: 4px;
      font-weight: 600;
      font-size: 12px;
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
      title: v.info.title,
      window: v.window,
      sources: this.catalog.sources(v.info.sourceIds),
      events: v.events === null ? null : eventsNear(v.events, box),
    }));
  });

  protected readonly magnitude = magnitudeText;
  protected readonly depth = depthText;

  protected when(time: number): string {
    return whenText(time, this.live.now());
  }

  protected heading(title: string): string {
    return $localize`:Accessible name of the live events near a place, with the layer's title@@live.nearby.label:Around here now: ${title}:layer:`;
  }

  /** "No earthquakes within 100 km in the last 24 hours." */
  protected none(window: string | null): string {
    const km = formatNumber(NEAR_KM);
    const span = windowText(window);
    return $localize`:Live events near a place, none@@live.nearby.none:No earthquakes within ${km}:km: km in ${span}:window:.`;
  }

  /** "12 km away" or "inside" (the place's box). */
  protected distance(km: number): string {
    if (km === 0) {
      return $localize`:A live event inside the bounding box of the selected place@@live.nearby.inside:inside the place's bounding box`;
    }
    const n = formatNumber(km);
    return $localize`:Distance of a live event from the selected place@@live.nearby.away:${n}:km: km away`;
  }
}
