import { inject, Injectable } from '@angular/core';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { PlaceArtifact } from '../../../interfaces/place';
import {
  FINEST_LEVEL_VIEWS,
  hasPlaceView,
  PLACE_VIEW_ANCHORS,
  PLACE_VIEW_ICONS,
  PLACE_VIEW_IDS,
  PlaceViewLink,
  placeViewTitle,
  tabOfView,
} from './place-views';

/** Which written views a place has, and on which tab each is (ADR-0104). */
@Injectable({ providedIn: 'root' })
export class PlaceViewsService {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);

  /** The place's views in the app's order; none until its file, the content and the catalog are read. */
  of(file: Pick<PlaceArtifact, 'datasets' | 'level'> | null | undefined): PlaceViewLink[] {
    // The catalog lists its levels coarse first.
    const finest = this.catalog.country()?.levels.at(-1)?.id;
    return PLACE_VIEW_IDS.flatMap((id) => {
      if (FINEST_LEVEL_VIEWS.has(id) && file?.level !== finest) {
        return [];
      }
      const view = this.content.view(id);
      const tab = tabOfView(
        view,
        this.catalog.datasets(),
        this.catalog.categoryInfos(),
        this.catalog.overlays(),
      );
      return tab && hasPlaceView(view, file)
        ? [
            {
              id,
              tab,
              title: placeViewTitle(id),
              icon: PLACE_VIEW_ICONS[id],
              anchor: PLACE_VIEW_ANCHORS[id],
            },
          ]
        : [];
    });
  }
}
