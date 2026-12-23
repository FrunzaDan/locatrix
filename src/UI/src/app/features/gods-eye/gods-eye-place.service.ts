import { computed, DestroyRef, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { ContentStore } from '../../core/stores/content-store.service';
import { fold } from '../../core/i18n/text';
import { DossierPlace } from './dossier/place-dossier.component';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { commandLine } from './command/command-text';
import { CoordinatePoint, inBox, parseCoordinates } from './command/coordinates';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { IconName } from '../../core/config/icons.constants';
import { FALLBACK_CATEGORY_ICON } from '../../shared/indicators/data-icons';
import { overlayIcon } from '../../shared/indicators/thing-icons';
import { FeatureEntry, featureEntries, matchFeatures } from './feature-search';
import { subUnitFacts } from './sub-unit-facts';
import { PlaceNames } from '../../shared/geography/place-names';

const MAX_SUGGESTIONS = 30;

/** A place offered by the search. */
export interface PlaceSuggestion {
  readonly id: string;
  readonly name: string;
  /** Its name where the county is not beside it: with the county when another place has the same name. */
  readonly label: string;
  /** Its county (a municipality) or its level's name. */
  readonly detail: string;
  readonly key: string;
  readonly level: GeoLevel;
  readonly coarse: boolean;
  /** Of a town: its name without its kind, folded ("sibiu" of "Municipiul Sibiu"). */
  readonly town?: string;
}

/** A named overlay feature offered by the search (ADR-0075), after the places. */
export interface FeatureSuggestion {
  readonly kind: 'feature';
  readonly layerId: string;
  readonly id: string;
  readonly name: string;
  /** Its layer's title, and the place holding it when the index gives one. */
  readonly detail: string;
  /** Its layer's category icon. */
  readonly icon: IconName;
  /** [longitude, latitude]. */
  readonly position: readonly [number, number];
}

/** The search index's state: not asked for yet, loading, failed, or its entries. */
type FeatureIndexState = 'idle' | 'loading' | 'failed' | readonly FeatureEntry[];

/** "Sibiu" of "Municipiul Sibiu", whose kind is "municipiu"; the name itself when it does not start with its kind. */
function withoutKind({ name, kind }: Pick<GeoEntity, 'name' | 'kind'>): string {
  const [first, ...rest] = name.split(' ');
  return kind && rest.length > 0 && fold(first).startsWith(fold(kind)) ? rest.join(' ') : name;
}

/** Coordinates typed in the search, as its one line. */
export interface PointSuggestion {
  readonly point: CoordinatePoint;
  readonly text: string;
  readonly detail: string;
  /** Outside the country's box: shown, not chosen. */
  readonly disabled: boolean;
}

/**
 * The place selected on God's Eye (`place=`), what the dossier says of it before any value, and the place search: names,
 * decimal coordinates since wave A (ADR-0073), and the named features of the overlays since wave C (ADR-0075), from
 * the country's search index, loaded the first time something is typed.
 */
@Injectable()
export class GodsEyePlace {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);
  private readonly content = inject(ContentStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly destroyRef = inject(DestroyRef);

  /** The link's place (a former id gives its current place, ADR-0023) at a level with boundaries, then the user's. */
  readonly selectedId = linkedSignal({
    source: () => ({
      link: { place: this.link.query.place() },
      deps: {
        entity: this.geography.entity(this.geography.currentId(this.link.query.place())),
        levels: this.levels.boundaryLevels(),
      },
    }),
    computation: this.link.writes.follow<
      { place: string | undefined },
      { entity: GeoEntity | undefined; levels: GeoLevel[] },
      string | null
    >((_, { entity, levels }) => (entity && levels.includes(entity.level) ? entity.id : null)),
  });
  readonly selectedEntity = computed(() => this.geography.entity(this.selectedId()));

  /** The dossier's head: the place, its level, its parent and its facts. */
  readonly dossierPlace = computed<DossierPlace | null>(() => {
    const entity = this.selectedEntity();
    if (!entity) {
      return null;
    }
    const parent =
      entity.level === this.levels.fineLevel() ? this.geography.entity(entity.parentId) : undefined;
    return {
      id: entity.id,
      name: entity.name,
      level: entity.level,
      levelLabel: this.levels.levelName(entity.level),
      facts: this.placeFacts(entity, parent),
      countryName: this.levels.countryName(),
      parent: parent ? { id: parent.id, name: parent.name } : undefined,
      levelNames: Object.fromEntries(
        (this.catalog.country()?.levels ?? []).map((l) => [l.id, l.name]),
      ),
    };
  });

  // ── Search ────────────────────────────────────────────────────────────────
  readonly query = signal('');
  private readonly searchable = computed<PlaceSuggestion[]>(() => {
    const levels = this.levels.boundaryLevels();
    return this.geography
      .entities()
      .filter((e) => levels.includes(e.level))
      .map((e) => {
        const parent =
          e.level === this.levels.fineLevel() ? this.geography.entity(e.parentId) : undefined;
        const detail = parent ? `${parent.name}` : this.levels.levelName(e.level);
        return {
          id: e.id,
          name: e.name,
          label: this.placeNames.name(e.id),
          detail,
          key: fold(e.name),
          level: e.level,
          coarse: e.level !== this.levels.fineLevel(),
          ...(e.urban ? { town: fold(withoutKind(e)) } : {}),
        };
      });
  });
  /** Places whose name starts with the query first (counties before municipalities), then other matches. */
  readonly suggestions = computed(() => this.searchPlaces(this.query()));
  /**
   * Coordinates typed in the search (wave A, ADR-0073): one line "Go to 45.75000° N, 21.23000° E", disabled with the
   * reason when the point lies outside the country's box.
   */
  readonly pointSuggestion = computed<PointSuggestion | null>(() => {
    const point = parseCoordinates(this.query());
    if (!point) {
      return null;
    }
    const box = this.levels.bbox();
    const { text, detail, disabled } = commandLine(
      { kind: 'point', point, inside: !box || inBox(point, box) },
      this.levels.countryName(),
    );
    return { point, text, detail, disabled };
  });

  private readonly featureIndex = signal<FeatureIndexState>('idle');
  /** Whether the overlays' feature names are being loaded (the first search). */
  readonly featuresLoading = computed(() => this.featureIndex() === 'loading');
  /** Whether the overlays' feature names could not be loaded (the search still finds places). */
  readonly featuresFailed = computed(() => this.featureIndex() === 'failed');
  /** Named overlay features matching the search, best first, at most 8 (after the places). */
  readonly featureSuggestions = computed(() => this.searchFeatures(this.query()));

  /** The search field's text: the suggestions follow it, and the first text loads the overlays' feature names. */
  search(text: string): void {
    this.query.set(text);
    if (text.trim()) {
      this.loadFeatureIndex();
    }
  }

  /**
   * Loads the country's search index of overlay features once (ADR-0075); none published, or a failed load, leaves the
   * search to places and coordinates.
   */
  loadFeatureIndex(): void {
    const country = this.catalog.country();
    if (this.featureIndex() !== 'idle' || !country) {
      return;
    }
    if (!country.searchIndex) {
      this.featureIndex.set([]);
      return;
    }
    this.featureIndex.set('loading');
    this.dataSource
      .searchIndex(country.code)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (index) =>
          this.featureIndex.set(
            featureEntries(index, new Set(this.catalog.overlays().map((o) => o.id))),
          ),
        error: () => this.featureIndex.set('failed'),
      });
  }

  /**
   * The overlay features whose name matches a text (also for the command box's "go …"), best first, at most 8: names
   * starting with it, then a word starting with it, then containing it; diacritics ignored. Empty until the index is
   * loaded (`loadFeatureIndex`).
   */
  searchFeatures(query: string): readonly FeatureSuggestion[] {
    const index = this.featureIndex();
    if (typeof index === 'string') {
      return [];
    }
    const overlays = new Map(this.catalog.overlays().map((o) => [o.id, o]));
    return matchFeatures(index, query, this.content.byName()).map((e) => {
      const overlay = overlays.get(e.layerId);
      const place = e.place ? this.placeNames.known(e.place) : undefined;
      return {
        kind: 'feature',
        layerId: e.layerId,
        id: e.id,
        name: e.name,
        detail: [overlay?.title ?? e.layerId, place].filter(Boolean).join(' · '),
        icon: overlay ? overlayIcon(overlay) : FALLBACK_CATEGORY_ICON,
        position: e.position,
      };
    });
  }

  /** The search's places for a text (also the command box's "go …"), best first, at most 30. */
  searchPlaces(query: string): readonly PlaceSuggestion[] {
    const q = fold(query.trim());
    if (!q) {
      return [];
    }
    const words = this.searchable().filter((s) => s.key.includes(q));
    const rank = (s: (typeof words)[number]) =>
      (s.key.startsWith(q) || s.key.includes(' ' + q) ? 0 : 2) + (s.coarse ? 0 : 1);
    const byName = this.content.byName();
    return words
      .sort((a, b) => rank(a) - rank(b) || byName(a.name, b.name))
      .slice(0, MAX_SUGGESTIONS);
  }

  private placeFacts(entity: GeoEntity, parent: GeoEntity | undefined): string[] {
    const facts: string[] = [];
    if (parent) {
      const kind = entity.kind ? entity.kind[0].toUpperCase() + entity.kind.slice(1) : null;
      const area =
        entity.urban === undefined
          ? null
          : entity.urban
            ? $localize`:Place details, a municipality classed as urban@@godsEye.dossier.urban:urban`
            : $localize`:Place details, a municipality classed as rural@@godsEye.dossier.rural:rural`;
      facts.push(
        [kind, area, `${this.levels.levelName(parent.level)} ${parent.name}`]
          .filter(Boolean)
          .join(' · '),
      );
    }
    facts.push(
      ...subUnitFacts(
        this.geography.children(entity.id),
        (level) => this.levels.levelName(level),
        $localize`:Place details, count of sub-units without a kind ("3 other")@@godsEye.dossier.otherKind:other`,
      ),
    );
    return facts;
  }
}
