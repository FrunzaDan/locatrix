import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { APP_CONFIG } from '../constants/app-config.constants';
import { BoundaryCollection, BoundsArtifact, GeoEntity, GeoLevel } from '../interfaces/geography';
import { LocatrixDataSource } from './data-source.service';
import { valueOf } from '../utils/resource-value';

/** Geographic reference data (entities + hierarchy) of the active country. */
@Injectable({ providedIn: 'root' })
export class GeographyStore {
  private readonly dataSource = inject(LocatrixDataSource);
  readonly countryCode = inject(APP_CONFIG).defaultCountry;

  readonly resource = rxResource({ stream: () => this.dataSource.geography(this.countryCode) });

  readonly entities = computed<readonly GeoEntity[]>(() => valueOf(this.resource)?.entities ?? []);
  readonly edition = computed(() => valueOf(this.resource)?.edition ?? '');

  private readonly byId = computed(() => new Map(this.entities().map((e) => [e.id, e] as const)));
  private readonly childrenByParent = computed(() => {
    const map = new Map<string, GeoEntity[]>();
    for (const e of this.entities()) {
      if (e.parentId) {
        const siblings = map.get(e.parentId);
        if (siblings) {
          siblings.push(e);
        } else {
          map.set(e.parentId, [e]);
        }
      }
    }
    return map;
  });

  readonly country = computed(() => this.byId().get(this.countryCode));

  entity(id: string | null | undefined): GeoEntity | undefined {
    return id ? this.byId().get(id) : undefined;
  }

  name(id: string): string {
    return this.byId().get(id)?.name ?? id;
  }

  atLevel(level: GeoLevel): GeoEntity[] {
    return this.entities()
      .filter((e) => e.level === level)
      .sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  }

  children(parentId: string): GeoEntity[] {
    return [...(this.childrenByParent().get(parentId) ?? [])].sort((a, b) =>
      a.name.localeCompare(b.name, 'ro'),
    );
  }

  boundaries(level: GeoLevel): Observable<BoundaryCollection> {
    return this.dataSource.boundaries(this.countryCode, level);
  }

  /** Each place's bounding box at a level published as vector tiles (to frame a place without its polygon). */
  bounds(level: GeoLevel): Observable<BoundsArtifact> {
    return this.dataSource.boundaryBounds(this.countryCode, level);
  }
}
