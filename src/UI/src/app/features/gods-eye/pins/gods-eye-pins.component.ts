import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  output,
  viewChild,
  viewChildren,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { MapFeatureRef } from '../../../shared/map/choropleth-map/map-types';
import { overlayFeatureBounds } from '../../../shared/map/in-view';
import { PointsAtDirective } from '../../../shared/map/map-pointing';
import {
  featureIcon,
  overlayFeatureIcons,
  overlayIcon,
} from '../../../shared/indicators/thing-icons';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { GodsEyeBoundaries } from '../gods-eye-boundaries.service';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyePlace } from '../gods-eye-place.service';
import { GodsEyeSelection } from '../gods-eye-selection.service';
import { GodsEyeValues } from '../gods-eye-values.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import { GodsEyePins, PinRef } from './gods-eye-pins.service';
import {
  featureName,
  PinRow,
  PinRowInView,
  PinValue,
  pinKey,
  placeValue,
  rowsInView,
  unionBox,
} from './pins';
import { PlaceNames } from '../../../shared/geography/place-names';

/**
 * The watch list in God's Eye's layer panel (wave C, ADR-0075): each pinned place or feature in the order pinned, with
 * its level or layer, for a place the fill indicator's value now (a coverage gap or "no value" said as such), and
 * whether it is in view. A row selects it (a feature switches its layer on if it was off); "Show all" fits the camera
 * to the pins whose position is known (a place's outline, a feature of a loaded file; a feature of a tiled layer has no
 * position in the browser). Values and positions are those of the data already loaded; nothing is invented.
 */
@Component({
  selector: 'lx-gods-eye-pins',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatIconButton, IconComponent, PointsAtDirective],
  templateUrl: './gods-eye-pins.component.html',
  styleUrl: './gods-eye-pins.component.scss',
})
export class GodsEyePinsComponent {
  /** A row was chosen: its place or feature is selected and its card opens. */
  readonly opened = output<void>();

  protected readonly pins = inject(GodsEyePins);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly values = inject(GodsEyeValues);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly levels = inject(GodsEyeLevels);
  private readonly viewport = inject(GodsEyeViewport);
  private readonly selection = inject(GodsEyeSelection);
  private readonly camera = inject(GodsEyeCamera);
  private readonly panels = inject(GodsEyePanels);
  private readonly place = inject(GodsEyePlace);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  // Material buttons: the element, not the component.
  private readonly removeButtons = viewChildren('removeButton', { read: ElementRef<HTMLElement> });

  /** The rows without the camera: names, values and positions change with the data, not with every camera move. */
  private readonly rows = computed<readonly PinRow[]>(() => {
    const entries = this.overlays.overlayEntries();
    const option = this.choice.option();
    const measured = this.values.measured();
    const viewed = this.values.viewed();
    const values = this.values.shownValues();
    const format = this.values.formatFn();
    const period = formatPeriod(this.values.selectedPeriod());
    return this.pins.pins().map((pin): PinRow => {
      if (pin.kind === 'place') {
        const entity = this.geography.entity(pin.id);
        return {
          pin,
          key: pinKey(pin),
          name: this.placeNames.name(pin.id),
          icon: null,
          chip: entity ? this.levels.levelName(entity.level) : '',
          value: option
            ? placeValue(
                pin.id,
                values,
                measured.gaps,
                format,
                (id) => viewed?.flag(id)?.label ?? null,
                period,
              )
            : null,
          layerOff: false,
          box: this.boundaries.placeBounds(pin.id) as PinRow['box'],
        };
      }
      const entry = entries.find((e) => e.info.id === pin.layerId);
      const title = entry?.info.title ?? pin.layerId;
      const feature = this.overlays.loadedFile(pin.layerId)?.features.find((f) => f.id === pin.id);
      return {
        pin,
        key: pinKey(pin),
        name: featureName(feature?.properties, title, pin.id),
        chip: title,
        icon: entry
          ? (featureIcon(overlayFeatureIcons(entry.info), feature?.properties ?? {}) ??
            overlayIcon(entry.info))
          : null,
        value: null,
        layerOff: !!entry && !entry.active,
        box: feature ? overlayFeatureBounds(feature) : null,
      };
    });
  });

  /** The rows with where each stands against the camera. */
  protected readonly list = computed<readonly PinRowInView[]>(() =>
    rowsInView(this.rows(), this.viewport.box()),
  );

  /** The box "Show all" fits, and for how many pins its position is known. */
  protected readonly fit = computed(() => unionBox(this.rows().map((r) => r.box)));
  protected readonly unplaced = computed(() => this.rows().length - (this.fit()?.known ?? 0));

  protected readonly countText = computed(() => formatNumber(this.pins.pins().length));

  constructor() {
    // A fine-level place's outline is in the level's bounds file: asked for once a place of that level is pinned.
    effect(() => {
      const fine = this.levels.fineLevel();
      if (
        this.pins
          .pins()
          .some((p) => p.kind === 'place' && this.geography.entity(p.id)?.level === fine)
      ) {
        this.boundaries.fineBoundsWanted.set(true);
      }
    });
  }

  /** A pinned feature's point on the map; null for a place. */
  protected mapRef(pin: PinRef): MapFeatureRef | null {
    return pin.kind === 'feature' ? { layerId: pin.layerId, featureId: pin.id } : null;
  }

  protected isSelected(pin: PinRef): boolean {
    return pin.kind === 'place'
      ? this.place.selectedId() === pin.id
      : this.overlays.selectedFeature()?.layerId === pin.layerId &&
          this.overlays.selectedFeature()?.featureId === pin.id;
  }

  /** Selects the pinned place or feature; a feature's layer is switched on first when it was off. */
  protected open(row: PinRowInView): void {
    const pin = row.pin;
    if (pin.kind === 'place') {
      this.selection.goToPlace(pin.id);
      this.opened.emit();
      return;
    }
    this.selection.goToPinned({ layerId: pin.layerId, featureId: pin.id });
    this.opened.emit();
  }

  /** In code: Angular sets a translated `aria-label` with a value in it as a property, which names nothing. */
  protected removeLabel(name: string): string {
    return $localize`:Name of the button removing a pin; the name is the pin's@@pins.row.remove:Remove ${name}:INTERPOLATION: from the watch list`;
  }

  /** The row goes with its button: the focus goes to the next row's (or the last one's), else to the heading. */
  protected remove(row: PinRowInView, index: number): void {
    this.pins.remove(row.pin);
    this.focusNext(() => this.removeButtons()[Math.min(index, this.removeButtons().length - 1)]);
  }

  protected clear(): void {
    this.pins.clear();
    this.focusNext(() => undefined);
  }

  private focusNext(button: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => (button() ?? this.heading())?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected showAll(): void {
    const fit = this.fit();
    if (fit) {
      this.camera.map()?.fitBox(fit.box, this.panels.fitPadding());
    }
  }

  protected valueText(value: PinValue): string {
    const indicator = this.choice.option()?.indicator.name ?? '';
    switch (value.kind) {
      case 'value':
        return $localize`:A watch list row, the fill indicator's value of a place now; the period is e.g. 2024@@pins.row.value:${indicator}:indicator:: ${value.text}:value: (${value.period}:period:)`;
      case 'gap':
        return value.reason
          ? $localize`:A watch list row, the place's value is a coverage gap; reason is the source's flag@@pins.row.gap:${indicator}:indicator:: no value (${value.reason}:reason:)`
          : $localize`:A watch list row, the place's value is a coverage gap@@pins.row.gapPlain:${indicator}:indicator:: no value`;
      case 'none':
        return $localize`:A watch list row, the place has no value of the fill indicator at the level shown@@pins.row.none:${indicator}:indicator:: no value at the level shown`;
    }
  }
}
