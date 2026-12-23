import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { catchError, map, of } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { tableName, usesText } from './gallery-text';
import { ALL_ICONS, filterIcons, iconUses, useCount } from './icon-gallery';
import { SAMPLE_THEMES, SampleThemeDirective } from './sample-theme.directive';

/** Every icon of the app with what the tables use it for, found by its name or by those words. */
@Component({
  selector: 'lx-gallery-icons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [IconComponent, MatFormFieldModule, MatInput, SampleThemeDirective],
  templateUrl: './gallery-icons.component.html',
  styleUrl: './gallery-icons.component.scss',
})
export class GalleryIconsComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly country = inject(APP_CONFIG).defaultCountry;

  /** The modes of the cities' timetables; none where the country publishes no city transport. */
  private readonly modes = rxResource({
    stream: () =>
      this.dataSource.transitIndex(this.country).pipe(
        map((index) => [...new Set(index.feeds.flatMap((f) => f.modes))].sort()),
        catchError(() => of<string[]>([])),
      ),
  });
  private readonly live = computed(() =>
    (this.catalog.catalog()?.live ?? []).filter((l) => l.countryCode === this.country),
  );
  private readonly uses = computed(() =>
    iconUses(this.catalog.overlays(), this.live(), valueOf(this.modes) ?? []),
  );

  protected readonly query = signal('');
  protected readonly icons = computed(() => {
    const uses = this.uses();
    return filterIcons(this.query(), uses).map((name) => {
      const own = uses.get(name) ?? [];
      return { name, uses: own, count: usesText(useCount(own)) };
    });
  });
  protected readonly themes = SAMPLE_THEMES;
  protected readonly tableName = tableName;
  protected readonly shown = computed(
    () =>
      $localize`:Icon gallery, how many icons the filter leaves@@iconGallery.icons.shown:Icons shown: ${formatNumber(this.icons().length)}:shown: of ${formatNumber(ALL_ICONS.length)}:total:`,
  );
}
