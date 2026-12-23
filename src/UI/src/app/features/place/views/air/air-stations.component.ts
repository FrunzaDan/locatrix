import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { forkJoin, take } from 'rxjs';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { formatNumber, formatValue } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { valueOf } from '../../../../core/stores/resource-value';
import { themedColor } from '../../../../core/theme/palette';
import { COLOR_THEME } from '../../../../core/theme/theme.service';
import { OverlayProperty } from '../../../../interfaces/catalog';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceNames } from '../../../../shared/geography/place-names';
import { centreSources, levelCentres } from '../../../../shared/map/place-centres';
import { BAND_STYLE, bandRangeText, shownBand } from '../../../../shared/map/value-bands';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../../shared/ui/view-state/view-state.component';
import { mapLayersLink, placeLink } from '../../../../shared/url/app-links';
import { airNear, AirSettings, AirStation, latestMean, PollutantAir } from './nearest-air';

/** The nearest station of each pollutant with its yearly means, or how far it is when none is near. */
@Component({
  selector: 'lx-air-stations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MatButton,
    NgTemplateOutlet,
    RouterLink,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './air-stations.component.html',
  styleUrl: './air-stations.component.scss',
})
export class AirStationsComponent {
  readonly place = input.required<GeoEntity>();
  readonly settings = input.required<AirSettings>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly theme = inject(COLOR_THEME);

  private readonly layer = computed(() =>
    this.catalog.overlays().find((o) => o.id === this.settings().layerId),
  );
  protected readonly files = rxResource({
    params: () => {
      const layer = this.layer();
      return layer ? { layer: layer.id, level: this.place().level } : undefined;
    },
    stream: ({ params }) =>
      forkJoin({
        stations: this.dataSource.overlay(params.layer),
        centres: levelCentres(this.geography, this.catalog, params.level).pipe(take(1)),
      }),
  });

  private readonly air = computed<PollutantAir[] | null>(() => {
    const files = valueOf(this.files);
    const layer = this.layer();
    const centre = files?.centres.get(this.place().id);
    return files && layer && centre
      ? airNear(this.settings(), layer, files.stations, centre)
      : null;
  });
  protected readonly ready = computed(() => !!valueOf(this.files));

  protected readonly pollutants = computed(() =>
    (this.air() ?? []).map((air) => {
      const { nearest, near, years } = air;
      const latest = nearest ? latestMean(air, nearest) : null;
      const property = years.at(-1)?.property;
      return {
        id: air.id,
        label: air.label,
        what: air.what,
        unit: property?.unit ?? '',
        years: years.map((y) => y.year),
        span: years.length > 0 ? `${years[0].year}–${years[years.length - 1].year}` : '',
        near,
        nearest: nearest && this.row(air, nearest),
        latest: latest && {
          year: String(latest.year),
          value: formatValue(
            latest.value,
            latest.property.unit ?? '',
            latest.property.decimals ?? 0,
          ),
          band: this.band(latest.property, latest.value),
        },
        others: air.others.map((s) => this.row(air, s)),
        withoutMean: air.withoutMean.map((s) => `${s.name} (${this.km(s.km)})`).join(', '),
        limits: (property?.bands ?? []).map((b, i) => ({
          ...this.style(b.rating),
          label: b.label,
          range: property ? bandRangeText(property, i) : '',
        })),
      };
    }),
  );
  /** Whether no pollutant has a station near enough. */
  protected readonly noneNear = computed(
    () => this.pollutants().length > 0 && this.pollutants().every((p) => !p.near),
  );

  /** "2021–2024". */
  protected readonly span = computed(() => this.pollutants()[0]?.span ?? '');

  protected readonly maxKm = computed(() => formatValue(this.settings().maxKm, 'km'));
  protected readonly map = computed(() =>
    mapLayersLink([this.settings().layerId], this.place().id),
  );
  protected readonly who = computed(() => this.content.view('air')?.text('who') ?? '');
  protected readonly sources = computed(() => this.catalog.sources(this.layer()?.sourceIds ?? []));
  protected readonly centreSources = computed(() =>
    centreSources(this.catalog, this.place().level),
  );

  private row(air: PollutantAir, station: AirStation) {
    return {
      id: station.id,
      name: station.name,
      km: this.km(station.km),
      type: this.typeText(station.type),
      place: station.placeId
        ? {
            here: station.placeId === this.place().id,
            name: this.placeNames.name(station.placeId),
            link: placeLink(station.placeId).commands,
          }
        : null,
      cells: air.years.map(({ year, property }, i) => {
        const value = station.means[i];
        return {
          year,
          text: value === null ? '–' : formatNumber(value, property.decimals ?? 0),
          band: value === null ? null : this.band(property, value),
        };
      }),
    };
  }

  private band(property: OverlayProperty, value: number) {
    const band = shownBand(property, value);
    return band ? { ...this.style(band.rating), label: band.label } : null;
  }

  private style(rating: keyof typeof BAND_STYLE) {
    const { icon, color } = BAND_STYLE[rating];
    return { icon, color: themedColor(color, this.theme()) };
  }

  private typeText(type: string | null): string {
    return this.layer()?.style.categories?.find((c) => c.value === type)?.label ?? '';
  }

  private km(value: number): string {
    return formatValue(value, 'km', 1);
  }
}
