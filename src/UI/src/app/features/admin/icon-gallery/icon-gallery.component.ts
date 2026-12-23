import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { GalleryIconsComponent } from './gallery-icons.component';
import { GalleryLegendsComponent } from './gallery-legends.component';
import { GalleryMarkersComponent } from './gallery-markers.component';
import { GalleryOverlaysComponent } from './gallery-overlays.component';
import { problemText } from './gallery-text';
import { GalleryTopicsComponent } from './gallery-topics.component';
import { lookItems, overlayRows } from './icon-gallery';

/**
 * Every icon, map marker and legend style of the app in light and dark, with what needs a look first. All of it is read
 * from the icon tables and the published catalog (`icon-gallery.ts`).
 */
@Component({
  selector: 'lx-icon-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    GalleryIconsComponent,
    GalleryLegendsComponent,
    GalleryMarkersComponent,
    GalleryOverlaysComponent,
    GalleryTopicsComponent,
    ViewStateComponent,
  ],
  templateUrl: './icon-gallery.component.html',
  styleUrl: './icon-gallery.component.scss',
})
export class IconGalleryComponent {
  protected readonly catalog = inject(CatalogStore);
  private readonly country = inject(APP_CONFIG).defaultCountry;

  protected readonly look = computed(() =>
    lookItems(
      overlayRows(this.catalog.overlays()),
      (this.catalog.catalog()?.live ?? []).filter((l) => l.countryCode === this.country),
      this.catalog.categoryInfos(),
    ).map((item) => ({ ...item, text: problemText(item) })),
  );
  protected readonly lookCount = computed(() => formatNumber(this.look().length));
}
