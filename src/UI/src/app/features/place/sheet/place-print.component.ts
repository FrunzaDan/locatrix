import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { formatDate } from '../../../core/i18n/format';
import { ContentStore } from '../../../core/stores/content-store.service';
import { SourceInfo } from '../../../interfaces/catalog';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { DataDisclaimerComponent } from '../../../shared/ui/data-disclaimer/data-disclaimer.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { OVERVIEW_TAB } from '../place-tabs';
import { PlaceSheetComponent } from './place-sheet.component';
import { SheetPrint } from './sheet-print.service';

/**
 * What a place's page adds when it is printed, never on screen. The Overview prints as one page about the place
 * (`lx-place-sheet`, built only while printing); any other tab prints itself, with its sources here when it does not name
 * them. Both end with the day and the address. The host's class `has-sheet` tells the page to leave its tabs out.
 */
@Component({
  selector: 'lx-place-print',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataDisclaimerComponent, PlaceSheetComponent, SourceAttributionComponent],
  templateUrl: './place-print.component.html',
  styleUrl: './place-print.component.scss',
  host: { '[class.has-sheet]': '!!sheet()' },
})
export class PlacePrintComponent {
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact | null>();
  /** The tab that is open. */
  readonly active = input.required<string>();
  /** The sources of the open tab, when it does not name them itself. */
  readonly sources = input.required<readonly SourceInfo[]>();

  private readonly print = inject(SheetPrint);
  private readonly content = inject(ContentStore);
  private readonly document = inject(DOCUMENT);
  protected readonly appName = inject(APP_CONFIG).appName;
  /** The last navigation that ended wrote the address anew. */
  private readonly navigated = toSignal(
    inject(Router).events.pipe(filter((event) => event instanceof NavigationEnd)),
  );

  /** The one page's data while it is printed; null when the open tab prints itself. */
  protected readonly sheet = computed(() => {
    const file = this.file();
    const view = this.content.view('one-page');
    const wanted = this.active() === OVERVIEW_TAB || this.print.asked();
    return this.print.printing() && wanted && file && view ? { file, view } : null;
  });
  protected readonly printedOn = computed(() => {
    this.print.printing();
    return formatDate(new Date().toISOString());
  });
  /** The page's address; the one page's is the place's own, without the tab that was open. */
  protected readonly link = computed(() => {
    this.navigated();
    const { href, origin, pathname } = this.document.location;
    return this.sheet() ? `${origin}${pathname}` : href;
  });
}
