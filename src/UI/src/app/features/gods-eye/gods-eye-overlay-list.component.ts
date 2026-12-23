import { FORM_FIELD_DEFAULTS } from '../../core/config/form-field-defaults';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { OverlayInfo } from '../../interfaces/catalog';
import { COLOR_THEME } from '../../core/theme/theme.service';
import { IconName } from '../../core/config/icons.constants';
import { categoryIcon } from '../../shared/indicators/data-icons';
import { featureIcon, overlayIcon } from '../../shared/indicators/thing-icons';
import { formatNumber, formatUtcDate } from '../../core/i18n/format';
import { lineCount } from '../../shared/map/line-layer';
import { formatLocale, pluralCategory } from '../../core/i18n/locale';
import { byteSizeText, overlayLoadSize } from '../../shared/map/overlay-size';
import { geometryIcon } from '../../shared/map/map-motion';
import {
  KindLegendComponent,
  LegendKind,
} from '../../shared/map/kind-legend/kind-legend.component';
import { MapMarkerComponent } from '../../shared/map/map-marker/map-marker.component';
import { classRangeText, drawnIcons, OTHER_COLOR } from '../../shared/map/overlay-format';
import { themedColor } from '../../core/theme/palette';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../shared/ui/new-tab-link/new-tab-link.component';
import { partialFileNote } from './overlays/overlay-file';
import { OverlayTimeComponent } from './overlays/overlay-time/overlay-time.component';
import { StatusTagComponent } from '../../shared/ui/status-tag/status-tag.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { LayerShortcuts } from './finder/layer-shortcuts.service';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GodsEyeViewport } from './gods-eye-viewport.service';
import { groupOverlays } from './overlay-groups';
import { GodsEyeOverlays } from './gods-eye-overlays.service';
import { OverlayEntry } from './overlay-entry';

/**
 * The overlay switches of God's Eye's layer panel (ADR-0013): each overlay with its description, and while it is on
 * its period and size, whether to zoom in for it, its year (ADR-0045), status, download and licence, notes, "Colour by"
 * choice and legend.
 * Its host takes no box (`display: contents`), so the switches lay out in the panel as its own children.
 */
@Component({
  selector: 'lx-gods-eye-overlay-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    IconComponent,
    KindLegendComponent,
    MapMarkerComponent,
    MatFormFieldModule,
    MatIconButton,
    MatSelectModule,
    MatSlideToggle,
    MatTooltip,
    NewTabLinkComponent,
    OverlayTimeComponent,
    StatusTagComponent,
    ViewStateComponent,
  ],
  templateUrl: './gods-eye-overlay-list.component.html',
  styleUrl: './gods-eye-overlay-list.component.scss',
})
export class GodsEyeOverlayListComponent {
  protected readonly overlays = inject(GodsEyeOverlays);
  protected readonly catalog = inject(CatalogStore);
  protected readonly viewport = inject(GodsEyeViewport);
  private readonly shortcuts = inject(LayerShortcuts);

  /** The switches under their catalog category, in the catalog's order. */
  protected readonly groups = computed(() =>
    groupOverlays(this.overlays.overlayEntries(), this.catalog.categoryInfos(), (id) =>
      this.catalog.categoryName(id),
    ),
  );
  /** The theme drawn (D12): legend swatches and icons show the colours the map draws. */
  private readonly colorTheme = inject(COLOR_THEME);

  /** Pictures of a group's kind of data, of what a layer shows and of how it is drawn: decoration next to the names. */
  protected readonly categoryIcon = categoryIcon;
  protected readonly overlayIcon = overlayIcon;
  protected readonly geometryIcon = geometryIcon;
  protected readonly otherColor = OTHER_COLOR;
  protected readonly partialFileNote = partialFileNote;
  protected readonly classRangeText = classRangeText;
  /** What a status other than "published" means, next to the overlay's status tag. */
  protected readonly staleText = $localize`:Overlay status explained, the latest build of the layer failed@@godsEye.overlay.stale:The latest update failed; the previous version is shown.`;
  protected readonly partialText = $localize`:Overlay status explained, some source records were left out@@godsEye.overlay.partial:Some source records could not be used; see the update report.`;

  /** A switch turned by the reader: the layer finder remembers it (ADR-0117). */
  protected switchOverlay(id: string, on: boolean): void {
    this.shortcuts.switched(id, on);
    this.overlays.toggleOverlay(id, on);
  }

  /** Whether the map draws icons in the layer's points: its legend then shows the same discs. */
  protected hasIcons(info: OverlayInfo): boolean {
    return info.geometry === 'point' && drawnIcons(info) !== null;
  }

  /** The icon in the points of a layer of one kind of thing. */
  protected layerIcon(info: OverlayInfo): IconName | null {
    return featureIcon(drawnIcons(info), {});
  }

  /** The legend's entries with the icon the map draws for each. */
  protected legendKinds(entry: OverlayEntry): LegendKind[] {
    const icons = drawnIcons(entry.info);
    const property = entry.info.style.colorBy ?? '';
    return entry.kinds.map(({ value, label, color, icon, count }) => ({
      value,
      label,
      count,
      color,
      icon: featureIcon(icons, { [property]: value }),
      warning: icon !== undefined,
    }));
  }

  /** An overlay's notes, once its "Notes" were opened (they come with the catalog's details, ADR-0044). */
  protected notes(info: OverlayInfo): readonly string[] {
    return this.catalog.overlayDetails(info.id)?.notes ?? [];
  }

  protected ink(color: string | null): string | null {
    return color === null ? null : themedColor(color, this.colorTheme());
  }

  protected formatCount(n: number): string {
    return formatNumber(n);
  }

  /** A group header's "2 on": how many of its overlays are shown. */
  protected groupOn(n: number): string {
    const count = formatNumber(n);
    return pluralCategory(n) === 'one'
      ? $localize`:Layer group header, how many of its layers are on, plural form "one" (1)@@layerGroups.on.one:${count}:count: on`
      : $localize`:Layer group header, how many of its layers are on, plural forms "few" and "other"@@layerGroups.on.other:${count}:count: on`;
  }

  /**
   * An overlay's features in the map view ("1,204 in view"); null while its file loads (nothing to say yet). A layer
   * drawn from tiles cannot be counted in the browser: it says so, never 0. Counted in the browser from the file loaded.
   */
  protected viewCount(id: string): string | null {
    const counts = this.viewport.countsInView();
    if (!counts.has(id)) {
      return null;
    }
    const n = counts.get(id) ?? null;
    if (n !== null) {
      return $localize`:An overlay's features in the map view, counted in the browser@@layerGroups.inView:${formatNumber(n)}:count: in view`;
    }
    // No box yet (the map has not reported its view): not a tiled layer, so nothing is said.
    return this.viewport.box() === null
      ? null
      : $localize`:An overlay drawn from map tiles has no count in view@@layerGroups.notCounted:not counted (map tiles)`;
  }

  /**
   * "1.3 MB" beside an overlay's switch: its file, loaded whole when switched on; "tiles, up to 8.5 MB" when the year
   * shown is drawn from tiles (the map reads only those in view). Nothing when the catalog gives no size.
   */
  protected loadSize(entry: OverlayEntry): string {
    const load = overlayLoadSize(entry.info, entry.year);
    const size = load ? byteSizeText(load.bytes, formatLocale()) : '';
    if (!load || !size) {
      return '';
    }
    return load.upTo
      ? $localize`:Beside a layer switch drawn from map tiles, the most its tiles can download, e.g. "tiles, up to 8.5 MB"@@layerGroups.sizeTiles:tiles, up to ${size}:size:`
      : $localize`:Beside a layer switch, the size of the file switching it on downloads, e.g. "1.3 MB"@@layerGroups.size:${size}:size:`;
  }

  /**
   * How old the data is: "as of 13 Feb 2025", the source's own date, or "downloaded 2 Dec 2026" when the source gives
   * none. The dates only; whether that is old is not judged.
   */
  protected dataDate(info: OverlayInfo): string {
    const { sourceUpdatedAt, retrievedAt } = info.provenance;
    // The day alone: a source's time stamp may say no time zone.
    const day = (sourceUpdatedAt || retrievedAt || '').slice(0, 10);
    if (!day) {
      return '';
    }
    const date = formatUtcDate(day);
    return sourceUpdatedAt
      ? $localize`:Beside a layer switch, the source's own date of its data, e.g. "as of 13 Feb 2025"@@overlayKinds.asOf:as of ${date}:date:`
      : $localize`:Beside a layer switch whose source gives no date, when Clar downloaded the data@@overlayKinds.downloaded:downloaded ${date}:date:`;
  }

  /** Accessible name of the button that shows an overlay's description. */
  protected aboutLabel(title: string): string {
    return $localize`:Accessible name of the info button next to an overlay@@godsEye.overlay.about:About ${title}:overlay:`;
  }

  /** Accessible name of an overlay's legend (by its measure or its title). */
  protected legendLabel(name: string | undefined): string {
    return $localize`:Accessible name of an overlay's legend list@@godsEye.overlay.legend:${name}:name: legend`;
  }

  protected loadingOverlay(title: string): string {
    return $localize`:Shown while an overlay's file loads@@godsEye.overlay.loading:Loading ${title}:overlay:…`;
  }

  /** The note under a quantile legend, in the plural form of the language for its count of values. */
  protected quantileNote(n: number): string {
    const count = formatNumber(n);
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Note under an overlay legend in quantiles, plural form "one" (1)@@godsEye.overlay.quantileNoteOne:Each colour holds about the same number of the ${count}:count: values.`;
      case 'few':
        return $localize`:Note under an overlay legend in quantiles, plural form "few" (Romanian 0, 2–19; unused in English)@@godsEye.overlay.quantileNoteFew:Each colour holds about the same number of the ${count}:count: values.`;
      default:
        return $localize`:Note under an overlay legend in quantiles, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@godsEye.overlay.quantileNoteOther:Each colour holds about the same number of the ${count}:count: values.`;
    }
  }

  /** "2 points", "120 areas": an overlay's feature count in the plural form of the language. */
  protected featureCount(info: OverlayInfo): string {
    const n = info.featureCount;
    const count = formatNumber(n);
    if (info.geometry === 'line') {
      return lineCount(n);
    }
    const points = info.geometry === 'point';
    switch (pluralCategory(n)) {
      case 'one':
        return points
          ? $localize`:Overlay size, plural form "one" (English and Romanian 1)@@godsEye.overlay.pointsOne:${count}:count: point`
          : $localize`:Overlay size, plural form "one" (English and Romanian 1)@@godsEye.overlay.areasOne:${count}:count: area`;
      case 'few':
        return points
          ? $localize`:Overlay size, plural form "few" (Romanian 0, 2–19; unused in English)@@godsEye.overlay.pointsFew:${count}:count: points`
          : $localize`:Overlay size, plural form "few" (Romanian 0, 2–19; unused in English)@@godsEye.overlay.areasFew:${count}:count: areas`;
      default:
        return points
          ? $localize`:Overlay size, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@godsEye.overlay.pointsOther:${count}:count: points`
          : $localize`:Overlay size, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@godsEye.overlay.areasOther:${count}:count: areas`;
    }
  }

  /** "2025 · 7,816 points" or "2025 of 2001–2025": the year shown and, when the file is loaded, its features. */
  protected yearText(entry: OverlayEntry): string {
    const year = entry.year ?? '';
    const range = entry.info.period;
    if (entry.yearCount === null) {
      return $localize`:Under an overlay shown one year at a time, drawn from tiles; e.g. "2025 of 2001–2025"@@overlayTime.shownOf:${year}:year: of ${range}:range:`;
    }
    const count = formatNumber(entry.yearCount);
    return $localize`:Under an overlay shown one year at a time; count is its features in that year@@overlayTime.shownCount:${year}:year: · ${count}:count: in this year`;
  }

  /** The "colour by" choice that shows the overlay's own colours. */
  protected categoryName(entry: OverlayEntry): string {
    const colorBy = entry.info.style.colorBy;
    return entry.categories.length > 0
      ? (entry.info.properties.find((p) => p.id === colorBy)?.name ??
          $localize`:Overlay "Colour by" choice, its categories (when the property has no name)@@godsEye.overlay.category:Category`)
      : $localize`:Overlay "Colour by" choice, its single colour@@godsEye.overlay.oneColour:One colour`;
  }
}
