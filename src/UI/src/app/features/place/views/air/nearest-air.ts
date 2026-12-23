import { WrittenView } from '../../../../core/stores/country-content';
import { OverlayCollection, OverlayInfo, OverlayProperty } from '../../../../interfaces/catalog';
import { distanceKm } from '../../../../shared/live/live-near';
import { Centre } from '../../../../shared/map/place-centres';

/** "The air at the nearest station" (view `air`): which station speaks for a place, pure of any page. */

export interface AirPollutant {
  /** The view's figure id; the layer's properties are `<id>Mean` and `<id>Mean<year>`. */
  readonly id: string;
  readonly label: string;
  readonly what: string;
}

export interface AirSettings {
  readonly layerId: string;
  /** Farther than this, to one decimal as the page writes it, a station's values are not shown. */
  readonly maxKm: number;
  readonly pollutants: readonly AirPollutant[];
}

export interface YearMean {
  readonly year: number;
  readonly property: OverlayProperty;
}

export interface AirStation {
  readonly id: string;
  readonly name: string;
  readonly placeId: string | null;
  /** The value of the layer's colour property: what is near the station (traffic, industry). */
  readonly type: string | null;
  readonly km: number;
  /** One per year of {@link PollutantAir.years}; null: no annual mean. */
  readonly means: readonly (number | null)[];
}

export interface PollutantAir extends AirPollutant {
  readonly years: readonly YearMean[];
  /** The nearest station with an annual mean in any year, however far. */
  readonly nearest: AirStation | null;
  /** Whether `nearest` is within the distance. */
  readonly near: boolean;
  /** The other stations with an annual mean within the distance, nearest first. */
  readonly others: readonly AirStation[];
  /** Stations within the distance, nearer than `nearest`, that list the pollutant but have no annual mean in any year. */
  readonly withoutMean: readonly AirStation[];
}

/** The view's settings: the layer and the distance are the first figure's; null when one is missing. */
export function airSettings(view: WrittenView | undefined): AirSettings | null {
  const first = view?.figures[0];
  const layerId = first?.layers?.[0];
  return view && layerId && first?.number
    ? {
        layerId,
        maxKm: first.number,
        pollutants: view.figures.map((f) => ({
          id: f.id,
          label: f.label ?? f.id,
          what: f.text('what'),
        })),
      }
    : null;
}

/** The layer's annual means of a pollutant, oldest year first; the one without a year in its id is the layer's own. */
export function yearMeans(
  overlay: Pick<OverlayInfo, 'properties' | 'period'>,
  pollutant: string,
): YearMean[] {
  const own = `${pollutant}Mean`;
  return overlay.properties
    .filter((p) => p.id.startsWith(own))
    .map((property) => ({
      property,
      year: Number(property.id.slice(own.length) || overlay.period),
    }))
    .filter((m) => Number.isInteger(m.year))
    .sort((a, b) => a.year - b.year);
}

/** For each pollutant, the stations around `centre`. */
export function airNear(
  settings: AirSettings,
  overlay: OverlayInfo,
  file: OverlayCollection,
  centre: Centre,
): PollutantAir[] {
  // As the reader sees them: "10.0 km" is within 10 km.
  const within = (s: AirStation) => Math.round(s.km * 10) / 10 <= settings.maxKm;
  const stations = file.features.flatMap((f) => {
    if (f.geometry.type !== 'Point') {
      return [];
    }
    const [lng, lat] = f.geometry.coordinates as [number, number];
    return [{ properties: f.properties, km: distanceKm(centre[1], centre[0], lat, lng) }];
  });
  stations.sort((a, b) => a.km - b.km);

  // A year whose measurements are not published yet has no column: a dash would say that a station did not measure.
  const published = new Set(
    settings.pollutants
      .flatMap((p) => yearMeans(overlay, p.id))
      .filter(({ property }) =>
        file.features.some((f) => typeof f.properties[property.id] === 'number'),
      )
      .map((m) => m.year),
  );

  return settings.pollutants.map((pollutant) => {
    const years = yearMeans(overlay, pollutant.id).filter((m) => published.has(m.year));
    const notation = years.at(-1)?.property.group;
    const all = stations.map(({ properties, km }) => ({
      lists: String(properties['pollutants'] ?? '')
        .split(', ')
        .includes(notation ?? ''),
      station: {
        id: String(properties['id']),
        name: String(properties['name'] ?? ''),
        placeId: text(properties['uat']),
        type: text(properties[overlay.style.colorBy ?? '']),
        km,
        means: years.map(({ property }) => {
          const value = properties[property.id];
          return typeof value === 'number' ? value : null;
        }),
      } satisfies AirStation,
    }));
    const measured = (s: AirStation) => s.means.some((m) => m !== null);
    const withMean = all.map((s) => s.station).filter(measured);
    const nearest = withMean[0] ?? null;
    return {
      ...pollutant,
      years,
      nearest,
      near: !!nearest && within(nearest),
      others: withMean.slice(1).filter(within),
      withoutMean: all
        .filter(
          (s) =>
            s.lists &&
            !measured(s.station) &&
            within(s.station) &&
            s.station.km <= (nearest?.km ?? Infinity),
        )
        .map((s) => s.station),
    };
  });
}

/** The latest year with an annual mean at the station. */
export function latestMean(
  air: Pick<PollutantAir, 'years'>,
  station: AirStation,
): { readonly year: number; readonly value: number; readonly property: OverlayProperty } | null {
  for (let i = air.years.length - 1; i >= 0; i--) {
    const value = station.means[i];
    if (value !== null) {
      return { ...air.years[i], value };
    }
  }
  return null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}
