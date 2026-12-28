import { computed, inject, Injectable } from '@angular/core';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { fold } from '../../core/i18n/text';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoLevelInfo } from '../../interfaces/catalog';
import { GeoEntity } from '../../interfaces/geography';
import { searchEntry, SearchEntry } from '../indicators/search';

/** Said in a place search while the list of places is on its way: nothing was looked for yet. */
export const PLACES_LOADING = $localize`:Shown in a place search while the list of places is still loading@@search.places.loading:Loading the places…`;
/** Said in a place search, and on the dashboard, when the list of places could not be read. */
export const PLACES_FAILED = $localize`:Shown in a place search and on the dashboard when the list of places could not be loaded@@search.places.failed:The list of places could not be loaded. Reload the page to try again.`;

/** "Sibiu" of "Municipiul Sibiu", whose kind is "municipiu"; the name itself when it does not start with its kind. */
export function withoutKind({ name, kind }: Pick<GeoEntity, 'name' | 'kind'>): string {
  // Some published names have two spaces after the kind.
  const [first, ...rest] = name.split(/\s+/);
  return kind && rest.length > 0 && fold(first).startsWith(fold(kind)) ? rest.join(' ') : name;
}

/** The words a level is called by in any of the catalog's languages ("County", "county", "județ"). */
export function levelWords(level: Pick<GeoLevelInfo, 'name' | 'counts'>): string[] {
  const names = [level.name, ...Object.values(level.counts ?? {}).map((forms) => forms.one ?? '')];
  const words = names
    .flatMap((n) => n.replace('{n}', '').split(/[^\p{L}]+/u))
    // "de" and the like say no kind.
    .filter((w) => w.length > 2);
  return [...new Set(words)];
}

/**
 * How a place is found by what a reader types (the search palette, `lx-place-picker`): by its name, by its name without
 * its kind ("Roman" finds "Municipiul Roman" before "Românești"), by the names the configuration adds
 * (`placeAliases`), and with its kind or its parent beside the name ("județul Cluj", "Cluj county", "Florești Cluj").
 * Among equal matches the coarser level comes first, then towns before communes.
 */
@Injectable({ providedIn: 'root' })
export class PlaceSearch {
  private readonly geography = inject(GeographyStore);
  private readonly catalog = inject(CatalogStore);
  private readonly aliases = inject(APP_CONFIG).placeAliases ?? {};

  private readonly levels = computed(
    () =>
      new Map(
        (this.catalog.country()?.levels ?? []).map(
          (l, order) => [l.id, { order, words: levelWords(l) }] as const,
        ),
      ),
  );

  /** The place as a search entry that gives `item`. Read in a reactive context to follow the stores. */
  entry<T>(place: GeoEntity, item: T): SearchEntry<T> {
    const levels = this.levels();
    const level = levels.get(place.level);
    const parent = this.geography.entity(place.parentId);
    const short = withoutKind(place);
    return searchEntry(
      item,
      place.name,
      [],
      // The top of the hierarchy says nothing: every place lies in it.
      parent?.parentId ? [parent.name] : [],
      (level?.order ?? levels.size) + (place.urban ? 0 : 0.5),
      {
        names: [...(short === place.name ? [] : [short]), ...(this.aliases[place.id] ?? [])],
        kinds: [...(place.kind ? [place.kind] : []), ...(level?.words ?? [])],
      },
    );
  }
}
