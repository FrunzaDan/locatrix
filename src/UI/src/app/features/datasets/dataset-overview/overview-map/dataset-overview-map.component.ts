import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { APP_CONFIG } from '../../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { valueOf } from '../../../../core/stores/resource-value';
import { IndicatorDirection, IndicatorRef } from '../../../../interfaces/catalog';
import { GeoLevel } from '../../../../interfaces/geography';
import { ColorScale } from '../../../../shared/colour/color-scale';
import { BasemapService } from '../../../../shared/map/basemap.service';
import {
  ChoroplethMapComponent,
  MapTileBoundaries,
} from '../../../../shared/map/choropleth-map/choropleth-map.component';
import { placeLink } from '../../../../shared/url/app-links';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { PlaceNames } from '../../../../shared/geography/place-names';

/**
 * The dataset Overview's map (UX wave 3): every place of one level coloured by one indicator's published values (the
 * page computes them and the scale, Explore's), framed on the country. Boundaries load as the place page's map and
 * `/embed/map`: vector tiles when the level has them (a tile error falls back to the GeoJSON), else the GeoJSON. A
 * click (or Enter on the focused map) opens the place's page. Cooperative gestures: a page scroll never zooms.
 */
@Component({
  selector: 'lx-dataset-overview-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoroplethMapComponent, ViewStateComponent],
  templateUrl: './dataset-overview-map.component.html',
  styleUrl: './dataset-overview-map.component.scss',
})
export class DatasetOverviewMapComponent {
  readonly level = input.required<GeoLevel>();
  /** The indicator drawn: a place opens at its value of it. */
  readonly indicator = input<IndicatorRef | null>(null);
  readonly values = input.required<ReadonlyMap<string, number>>();
  readonly scale = input.required<ColorScale>();
  readonly format = input.required<(value: number) => string>();
  readonly flagOf = input<((id: string) => string | null) | null>(null);
  readonly legendTitle = input('');
  readonly legendPlaces = input('');
  readonly valueNote = input<string | null>(null);
  readonly direction = input<IndicatorDirection | undefined>(undefined);
  readonly attribution = input('');
  readonly ariaLabel = input.required<string>();
  /** The data is still loading: the skeleton stays over the map. */
  readonly loading = input(false);

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);
  protected readonly basemapStyle = inject(BasemapService).styleOf(() => this.config.basemaps[0]);

  private readonly tilesFailed = linkedSignal({ source: this.level, computation: () => false });
  private readonly tiles = computed<MapTileBoundaries | null>(() => {
    const level = this.level();
    const tiles = !this.tilesFailed() ? this.catalog.boundaryTiles(level) : undefined;
    return tiles
      ? {
          url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
          layer: tiles.layer,
          ids: this.geography.atLevel(level).map((p) => p.id),
        }
      : null;
  });
  private readonly boundaries = rxResource({
    params: () => (this.tiles() ? undefined : this.level()),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly boundaryCollection = computed(() => this.tiles() ?? valueOf(this.boundaries));
  /** The country's extent: the map shows the whole level. */
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly failed = computed(() => !!this.boundaries.error());
  protected readonly busy = computed(
    () => this.loading() || this.boundaries.isLoading() || !this.boundaryCollection(),
  );

  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);

  /** A click on a place (or Enter on the focused map): its page. */
  protected open(id: string): void {
    const { commands, fragment } = placeLink(id, this.indicator());
    void this.router.navigate(commands, { fragment });
  }

  /** The level's tiles could not be read: the GeoJSON instead (as Explore). */
  protected tilesBroken(): void {
    this.tilesFailed.set(true);
  }
}
