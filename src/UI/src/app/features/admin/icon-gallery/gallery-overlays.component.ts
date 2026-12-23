import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { geometryIcon } from '../../../shared/map/map-motion';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { themeName, whyText } from './gallery-text';
import { overlayRows } from './icon-gallery';
import { OverlayMarkComponent } from './overlay-mark.component';
import { SAMPLE_THEMES, SampleThemeDirective } from './sample-theme.directive';

/** Every map layer of the catalog with its marks and why each has its icon. */
@Component({
  selector: 'lx-gallery-overlays',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, OverlayMarkComponent, SampleThemeDirective, ScrollHintDirective],
  templateUrl: './gallery-overlays.component.html',
  styleUrls: ['./gallery-table.scss', './gallery-overlays.component.scss'],
})
export class GalleryOverlaysComponent {
  private readonly catalog = inject(CatalogStore);
  protected readonly rows = computed(() => overlayRows(this.catalog.overlays()));
  protected readonly themes = SAMPLE_THEMES;
  protected readonly themeName = themeName;
  protected readonly whyText = whyText;
  protected readonly geometryIcon = geometryIcon;
}
