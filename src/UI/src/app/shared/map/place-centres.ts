import { map, Observable } from 'rxjs';
import { CreditPart } from '../../core/data/download-credits';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { SourceInfo } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { boxCentre, levelBoxes, polygonCentroid } from './geometry';

/**
 * Where a place is, for a distance: the one rule every distance between places uses (ADR-0105), pure of any page.
 */

/** A point: [longitude, latitude]. */
export type Centre = readonly [number, number];

/**
 * What a level's centres are: `people` where the country publishes where people live (its lowest level), `area` the
 * middle of the polygon (counties, regions), `box` the middle of the box around a level drawn from tiles when an older
 * bundle publishes no centres.
 */
export type CentreRule = 'people' | 'area' | 'box';

type CentreCatalog = Pick<CatalogStore, 'country' | 'boundaryTiles' | 'boundarySource' | 'sources'>;

export function centreRule(
  catalog: Pick<CentreCatalog, 'country' | 'boundaryTiles'>,
  level: GeoLevel,
): CentreRule {
  if (catalog.country()?.centres?.level === level) {
    return 'people';
  }
  return catalog.boundaryTiles(level) ? 'box' : 'area';
}

/**
 * Every place's centre at a level. A centres file that fails is an error, never another rule in silence: the page
 * then says that positions could not be loaded.
 */
export function levelCentres(
  geography: Pick<GeographyStore, 'bounds' | 'boundaries' | 'centres'>,
  catalog: Pick<CentreCatalog, 'country' | 'boundaryTiles'>,
  level: GeoLevel,
): Observable<ReadonlyMap<string, Centre>> {
  switch (centreRule(catalog, level)) {
    case 'people':
      return geography.centres().pipe(map((file) => new Map(Object.entries(file.centres))));
    case 'box':
      return levelBoxes(geography, catalog, level).pipe(
        map((boxes) => new Map([...boxes].map(([id, box]) => [id, boxCentre(box)] as const))),
      );
    case 'area':
      return geography.boundaries(level).pipe(
        map(
          (file) =>
            new Map(
              file.features.flatMap((f) => {
                const centre = polygonCentroid(f);
                return centre ? [[f.id, centre] as const] : [];
              }),
            ),
        ),
      );
  }
}

/** Who publishes what a level's centres come from: the population grid's sources, or the boundaries'. */
export function centreSources(catalog: CentreCatalog, level: GeoLevel): readonly SourceInfo[] {
  const centres = catalog.country()?.centres;
  if (centres && centreRule(catalog, level) === 'people') {
    return catalog.sources(centres.sourceIds);
  }
  const source = catalog.boundarySource(level);
  return source ? [source] : [];
}

/** The credit of the published centres in a download that holds distances. */
export function centresCredit(
  level: GeoLevel,
  levelName: string,
  sources: readonly SourceInfo[],
): CreditPart {
  return {
    kind: 'geography',
    id: level,
    title: $localize`:Title of the points distances are measured from, in a download; level is the level's name, e.g. Municipality@@findNear.credit.title:${levelName}:level:: where people live`,
    sources,
    computed: [],
  };
}
