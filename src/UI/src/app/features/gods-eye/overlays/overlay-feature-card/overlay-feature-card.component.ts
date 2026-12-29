import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { OverlayFeature, OverlayInfo, SourceInfo } from '../../../../interfaces/catalog';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../../../shared/ui/new-tab-link/new-tab-link.component';
import { SourceAttributionComponent } from '../../../../shared/ui/source-attribution/source-attribution.component';
import { StatusTagComponent } from '../../../../shared/ui/status-tag/status-tag.component';
import { featureIcon, overlayFeatureIcons } from '../../../../shared/indicators/thing-icons';
import { placeLink } from '../../../../shared/url/app-links';
import { cardProperties, overlayValueText } from '../../../../shared/map/overlay-format';
import { NearbyPointsComponent } from '../../../../shared/map/nearby-points/nearby-points.component';
import { MapFeatureRef } from '../../../../shared/map/choropleth-map/map-types';
import { NearbyLayerInput, pointBox, pointPosition } from '../../../../shared/map/nearby';
import { BAND_STYLE, shownBand } from '../../../../shared/map/value-bands';
import { featureName } from '../../../../core/data/catalog-text';
import { themedColor } from '../../../../core/theme/palette';
import { COLOR_THEME } from '../../../../core/theme/theme.service';

/** The text of a link property's link. */
const OPEN = $localize`:Text of a link in a map feature's details card (opens the source's page)@@maps.overlayFeatureCard.open:Open`;

/**
 * The property every point overlay names its place with (ADR-0013, 2026-12-04 amendment): the canonical id of the UAT
 * that holds the point, absent for a point outside the country.
 */
const PLACE_PROPERTY = 'uat';
/** The property that shows the place's name; the place link goes on it, else on the id's own row. */
const PLACE_NAME_PROPERTY = 'municipality';

/** Everything an overlay publishes about one feature (a station, an earthquake), with its sources and notes. */
@Component({
  selector: 'lx-overlay-feature-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    NewTabLinkComponent,
    MatIconButton,
    IconComponent,
    SourceAttributionComponent,
    StatusTagComponent,
    NearbyPointsComponent,
  ],
  templateUrl: './overlay-feature-card.component.html',
  styleUrl: './overlay-feature-card.component.scss',
})
export class OverlayFeatureCardComponent {
  /** The theme drawn (D12): band icons in the colour the map draws. */
  private readonly theme = inject(COLOR_THEME);

  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }

  readonly overlay = input.required<OverlayInfo>();
  /** The feature's id and properties (from its GeoJSON file, or from the tile it was picked on). */
  readonly feature = input.required<
    Pick<OverlayFeature, 'id' | 'properties'> & { readonly geometry?: OverlayFeature['geometry'] }
  >();
  /** The page's overlay entries, for "Points nearby" (only the active ones are listed). */
  readonly layers = input<readonly NearbyLayerInput[]>([]);
  /** A point chosen in "Points nearby": the page selects it, its card opens. */
  readonly pointSelected = output<MapFeatureRef>();
  readonly sources = input.required<readonly SourceInfo[]>();
  /** The address of a place's page (`placeLink`). */
  protected readonly placeLink = placeLink;
  /** The layer's notes, from the catalog's details (ADR-0044); none until they are loaded. */
  readonly notes = input<readonly string[]>([]);
  readonly closed = output<void>();

  /**
   * The feature's [lng, lat] when it is a point: from its loaded file, or as the map drew it for a feature picked on a
   * tiled layer (`MapFeaturePick.position`); null for another geometry or a pick that carries no position.
   */
  protected readonly origin = computed(() => {
    const geometry = this.feature().geometry;
    return geometry ? pointPosition({ ...this.feature(), type: 'Feature', geometry }) : null;
  });
  protected readonly nearbyBox = computed(() => {
    const position = this.origin();
    return position ? pointBox(position) : null;
  });
  protected readonly self = computed<MapFeatureRef>(() => ({
    layerId: this.overlay().id,
    featureId: this.feature().properties.id,
  }));
  /** Whether to say why no list is offered: a point layer whose feature has no usable position. */
  protected readonly unlocated = computed(
    () => this.overlay().geometry === 'point' && this.nearbyBox() === null,
  );

  /** What the feature is, as the map draws it; none where the layer does not say. */
  protected readonly icon = computed(() =>
    featureIcon(overlayFeatureIcons(this.overlay()), this.feature().properties),
  );

  protected readonly name = computed(() => featureName(this.overlay(), this.feature().properties));

  protected readonly rows = computed(() => {
    const overlay = this.overlay();
    const properties = this.feature().properties;
    const shown = cardProperties(overlay, properties);
    const placeId = properties[PLACE_PROPERTY];
    const place = typeof placeId === 'string' && placeId !== '' ? placeId : null;
    // The place's page is linked from its name's row, or from the id's row when the layer shows no name.
    const linkRow = shown.some((p) => p.id === PLACE_NAME_PROPERTY && !isBlank(properties[p.id]))
      ? PLACE_NAME_PROPERTY
      : PLACE_PROPERTY;
    return shown.map((p) => {
      const value = properties[p.id];
      const missing = value === null || value === undefined || value === '';
      const isUrl = p.kind === 'url' && typeof value === 'string' && /^https?:\/\//.test(value);
      return {
        id: p.id,
        name: p.name,
        text: isUrl ? OPEN : overlayValueText(overlay, p, value),
        url: isUrl ? (value as string) : null,
        place: place !== null && p.id === linkRow && !missing ? place : null,
        missing,
        band:
          p.bands && typeof value === 'number'
            ? (({ rating, label }) => ({ label, ...BAND_STYLE[rating] }))(shownBand(p, value)!)
            : null,
      };
    });
  });
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}
