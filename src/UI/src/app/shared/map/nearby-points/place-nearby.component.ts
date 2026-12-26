import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map, Observable } from 'rxjs';
import { OverlayCollection, OverlayInfo } from '../../../interfaces/catalog';
import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { featureNamer, MAP_GAPS_VIEW } from '../../../core/stores/country-content';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { featureBounds } from '../geometry';
import { byteSizeText } from '../overlay-size';
import { formatLocale } from '../../../core/i18n/locale';
import { Box, isListable, NearbyLayerInput } from '../nearby';
import { valueOf } from '../../../core/stores/resource-value';
import { mapLayersLink } from '../../url/app-links';
import { NearbyPointsComponent } from './nearby-points.component';

type FileState = OverlayCollection | 'loading' | 'failed';

/**
 * "Points nearby" on the place page (wave 17): the point overlays the catalog lists for the country, loaded only when
 * the reader presses the button (so the page's first load is unchanged), measured from the place's bounding box (the
 * level's bounds file when it is tiled, else its boundary polygon). Not offered for a level without boundaries (the
 * country).
 */
@Component({
  selector: 'lx-place-nearby',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NearbyPointsComponent, RouterLink],
  template: `
    @if (offered()) {
      <section class="lx-card no-print" aria-labelledby="place-nearby">
        <h2
          id="place-nearby"
          tabindex="-1"
          i18n="Heading of the points of map layers near a place@@nearby.place.heading"
        >
          Points nearby
        </h2>
        <p class="lx-card-subtitle" id="place-nearby-intro">{{ intro() }}</p>
        <fieldset class="layers" aria-describedby="place-nearby-intro">
          <legend
            class="lx-muted"
            i18n="
              Legend of the layer checkboxes under a place's points nearby@@placeFix.nearby.legend"
          >
            Map layers to list
          </legend>
          @for (o of listable(); track o.id) {
            <label class="layer-choice">
              <input
                type="checkbox"
                [checked]="isTicked(o.id)"
                (change)="onChange(o.id, $event)"
                [attr.data-testid]="'nearby-layer-' + o.id"
              />
              <span>{{ o.title }}</span>
              @if (sizeText(o); as size) {
                <!-- What ticking it downloads (the layer's file as published). -->
                <span class="lx-muted size">{{ size }}</span>
              }
            </label>
          }
        </fieldset>
        @for (gap of gaps(); track gap.id) {
          <p class="lx-muted gap" [attr.data-testid]="'nearby-gap-' + gap.id">
            {{ gap.title }}: {{ gap.why }}
          </p>
        }
        @if (onMap(); as map) {
          <a
            class="on-map"
            [routerLink]="map.commands"
            [queryParams]="map.queryParams"
            data-testid="nearby-on-map"
            i18n="
              Link under the ticked map layers of a place's points nearby, opens the full-screen map
              with them@@nearby.place.onMap"
            >Show these layers on the map</a
          >
        }
        @if (ticked().size > 0) {
          @if (boxState() === 'loading') {
            <p class="lx-muted" i18n="The place's extent is loading@@nearby.place.boxLoading">
              Loading the place's extent…
            </p>
          } @else if (boxState() === 'missing') {
            <p
              class="lx-muted"
              i18n="
                The place's extent is not published or could not be loaded@@nearby.place.boxMissing"
            >
              The place's extent could not be loaded, so no distance can be measured.
            </p>
          } @else {
            <!-- The list's code (and the radius buttons') loads with the first ticked layer, not with the page. -->
            @defer (on immediate) {
              <lx-nearby-points
                [box]="box()"
                [layers]="layers()"
                [heading]="false"
                [layerLevel]="3"
              />
            }
          }
        }
      </section>
    }
  `,
  styles: `
    /* No box of its own in the page's column: nothing (not even a gap) where it is not offered. */
    :host {
      display: contents;
    }
    h2 {
      margin: 0 0 12px;
      scroll-margin-top: var(--lx-scroll-top, 72px);
    }
    .layers {
      border: 0;
      margin: 0 0 12px;
      padding: 0;
    }
    legend {
      padding: 0;
      font-size: var(--lx-fs-md);
    }
    .layer-choice {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 32px;
      cursor: pointer;
    }
    .size {
      font-size: var(--lx-fs-sm);
      font-variant-numeric: tabular-nums;
    }
    .gap {
      margin: 0 0 8px;
      font-size: var(--lx-fs-sm);
    }
    .on-map {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      font-size: var(--lx-fs-md);
    }
    .layer-choice input {
      width: 18px;
      height: 18px;
      margin: 0;
    }
  `,
})
export class PlaceNearbyComponent {
  readonly place = input.required<GeoEntity>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly content = inject(ContentStore);
  private readonly destroyRef = inject(DestroyRef);

  /** Point overlays the app can list (GeoJSON, not tiles), in catalog order. */
  protected readonly listable = computed(() => this.catalog.overlays().filter(isListable));
  /** Point overlays drawn from tiles: passed on so the list names them as not listed. */
  private readonly pointOverlays = computed(() =>
    this.catalog.overlays().filter((o) => o.geometry === 'point'),
  );
  protected readonly offered = computed(
    () => this.catalog.boundaryLevels().includes(this.place().level) && this.listable().length > 0,
  );

  /** The layers the reader ticked for this place (another place starts with none). */
  protected readonly ticked = linkedSignal<string, ReadonlySet<string>>({
    source: () => this.place().id,
    computation: () => new Set(),
  });
  /** The ticked layers on the full-screen map, framed on the place; null until one is ticked. */
  protected readonly onMap = computed(() =>
    this.ticked().size > 0 ? mapLayersLink([...this.ticked()], this.place().id) : null,
  );
  private readonly files = signal<ReadonlyMap<string, FileState>>(new Map());
  /** The country's words for points without a name of their own, as on the map page. */
  private readonly named = computed(() => featureNamer(this.content.view(MAP_GAPS_VIEW)));

  private readonly boxResource = rxResource({
    params: () =>
      this.ticked().size > 0 ? { level: this.place().level, id: this.place().id } : undefined,
    stream: ({ params }) => this.boxOf(params.level, params.id),
  });
  protected readonly box = computed<Box | null>(() => valueOf(this.boxResource) ?? null);
  protected readonly boxState = computed<'loading' | 'missing' | 'ready'>(() =>
    this.boxResource.isLoading() ? 'loading' : this.box() ? 'ready' : 'missing',
  );

  protected readonly layers = computed<NearbyLayerInput[]>(() => {
    const files = this.files();
    const named = this.named();
    const ticked = this.ticked();
    const stateOf = (id: string) => {
      const state = files.get(id);
      return typeof state === 'object' ? named(state) : state;
    };
    return this.pointOverlays().map((info) => ({
      info,
      // A tiled layer has no file to wait for: it is named as not listed once the reader asks for any layer.
      active: isListable(info) ? ticked.has(info.id) : ticked.size > 0,
      state: stateOf(info.id),
      year: null,
    }));
  });

  /** What each ticked layer is known to lack, in the country's words. */
  protected readonly gaps = computed(() => {
    const view = this.content.view(MAP_GAPS_VIEW);
    return this.listable()
      .filter((o) => this.ticked().has(o.id))
      .map((o) => ({ id: o.id, title: o.title, why: view?.text(o.id) ?? '' }))
      .filter((gap) => gap.why);
  });

  /** What the checkboxes do: nothing is fetched until one is ticked. */
  protected readonly intro = computed(
    () =>
      $localize`:What the checkboxes near a place do@@placeFix.nearby.intro:Tick a map layer to list its points near this place, measured in a straight line. Nothing is downloaded until you tick one.`,
  );

  /** "· 1.3 MB": what ticking the layer downloads; empty when the catalog gives no size. */
  protected sizeText(info: OverlayInfo): string {
    const size = byteSizeText(info.byteSize, formatLocale());
    return size
      ? $localize`:Beside a layer checkbox, the size of the file ticking it downloads, e.g. "1.3 MB"@@nearby.place.size:· ${size}:size:`
      : '';
  }

  protected isTicked(id: string): boolean {
    return this.ticked().has(id);
  }

  protected onChange(id: string, event: Event): void {
    this.toggle(id, (event.target as HTMLInputElement).checked);
  }

  protected toggle(id: string, on: boolean): void {
    this.ticked.update((s) => {
      const next = new Set(s);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
    if (on) {
      this.load(id);
    }
  }

  private load(id: string): void {
    if (this.files().has(id)) {
      return;
    }
    this.setFile(id, 'loading');
    this.dataSource
      .overlay(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.setFile(id, data),
        error: () => this.setFile(id, 'failed'),
      });
  }

  private setFile(id: string, state: FileState): void {
    this.files.update((m) => new Map(m).set(id, state));
  }

  /** The place's box: from the level's bounds file when its boundaries are tiled, else from its polygon. */
  private boxOf(level: GeoLevel, id: string): Observable<Box | null> {
    const tiled = this.catalog.country()?.boundaryTiles?.[level]?.boundsPath;
    return tiled
      ? this.geography.bounds(level).pipe(map((b) => b.bounds[id] ?? null))
      : this.geography.boundaries(level).pipe(
          map((c) => {
            const feature = c.features.find((f) => f.id === id);
            return feature ? featureBounds(feature) : null;
          }),
        );
  }
}
