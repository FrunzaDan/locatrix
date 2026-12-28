import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { APP_CONFIG } from '../config/app-config.constants';
import { ContentStore } from './content-store.service';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoEntity,
  GeoLevel,
  PlaceCentresArtifact,
} from '../../interfaces/geography';
import { LocatrixDataSource } from '../data/data-source.service';
import { valueOf } from './resource-value';

/** Geographic reference data (entities + hierarchy) of the active country. */
@Injectable({ providedIn: 'root' })
export class GeographyStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly config = inject(APP_CONFIG);
  readonly countryCode = this.config.defaultCountry;
  private readonly content = inject(ContentStore);

  readonly resource = rxResource({ stream: () => this.dataSource.geography(this.countryCode) });

  readonly entities = computed<readonly GeoEntity[]>(() => valueOf(this.resource)?.entities ?? []);
  /** The list of places has arrived: before that no place is known, which says nothing about whether it exists. */
  readonly ready = computed(() => this.entities().length > 0);
  /** The list of places could not be read. */
  readonly failed = computed(() => !!this.resource.error());
  readonly edition = computed(() => valueOf(this.resource)?.edition ?? '');

  private readonly byId = computed(() => new Map(this.entities().map((e) => [e.id, e] as const)));
  /** Former id → current id (ADR-0023). */
  private readonly byFormerId = computed(
    () =>
      new Map(this.entities().flatMap((e) => (e.formerIds ?? []).map((f) => [f, e.id] as const))),
  );
  private readonly childrenByParent = computed(() => {
    const map = new Map<string, GeoEntity[]>();
    for (const e of this.entities()) {
      // The parent, and the coarser places the geography lists in memberOf (a county's region).
      for (const parent of new Set([e.parentId, ...(e.memberOf ?? [])])) {
        if (parent) {
          const siblings = map.get(parent);
          if (siblings) {
            siblings.push(e);
          } else {
            map.set(parent, [e]);
          }
        }
      }
    }
    return map;
  });

  readonly country = computed(() => this.byId().get(this.countryCode));

  entity(id: string | null | undefined): GeoEntity | undefined {
    return id ? this.byId().get(id) : undefined;
  }

  /**
   * The current id of a place named in a link: the id itself, or the id that replaced a former one (ADR-0023), so
   * links shared before an id was corrected keep opening the place. Unknown ids are returned unchanged.
   */
  currentId(id: string): string;
  currentId(id: string | null | undefined): string | null | undefined;
  currentId(id: string | null | undefined): string | null | undefined {
    return id && !this.byId().has(id) ? (this.byFormerId().get(id) ?? id) : id;
  }

  name(id: string): string {
    return this.byId().get(id)?.name ?? id;
  }

  atLevel(level: GeoLevel): GeoEntity[] {
    const byName = this.content.byName();
    return this.entities()
      .filter((e) => e.level === level)
      .sort((a, b) => byName(a.name, b.name));
  }

  children(parentId: string): GeoEntity[] {
    const byName = this.content.byName();
    return [...(this.childrenByParent().get(parentId) ?? [])].sort((a, b) =>
      byName(a.name, b.name),
    );
  }

  boundaries(level: GeoLevel): Observable<BoundaryCollection> {
    return this.dataSource.boundaries(this.countryCode, level);
  }

  /** Each place's bounding box at a level published as vector tiles (to frame a place without its polygon). */
  bounds(level: GeoLevel): Observable<BoundsArtifact> {
    return this.dataSource.boundaryBounds(this.countryCode, level);
  }

  /** Where people live in each lowest-level place (ADR-0105); read through `levelCentres`. */
  centres(): Observable<PlaceCentresArtifact> {
    return this.dataSource.placeCentres(this.countryCode);
  }
}
