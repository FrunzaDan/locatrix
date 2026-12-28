import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { formatNumber, formatUtcDate } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { IconName } from '../../../core/config/icons.constants';
import { MAP_INK } from '../../../core/theme/palette';
import { thingIcon } from '../../../shared/indicators/thing-icons';
import { HeadingKeyComponent } from '../../../shared/map/heading-key/heading-key.component';
import { MapMarkerComponent } from '../../../shared/map/map-marker/map-marker.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { LayerShortcuts } from '../finder/layer-shortcuts.service';
import { GodsEyeTransit, TransitCity } from './gods-eye-transit.service';
import { GodsEyeStop } from './stop/gods-eye-stop.service';
import { StopFinderComponent } from './stop/stop-finder.component';
import { modeColors, modeName } from './transit-map';

/**
 * "Scheduled city transit" in God's Eye's overlays (wave B, ADR-0074): a switch, and while on the chip "Scheduled, not
 * live", the trains' clock's date and time it follows, the cities in view with the vehicles their timetables have under
 * way now (or why not: loading, failed, a date outside the feed's validity), the way to a stop (ADR-0116), how many city
 * files are loaded, the modes' legend and each city's source with its licence ("not stated" for most). The clock itself
 * is the timeline's.
 */
@Component({
  selector: 'lx-gods-eye-transit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatSlideToggle,
    HeadingKeyComponent,
    IconComponent,
    MapMarkerComponent,
    SourceAttributionComponent,
    StopFinderComponent,
    ViewStateComponent,
  ],
  templateUrl: './gods-eye-transit.component.html',
  styleUrl: './gods-eye-transit.component.scss',
})
export class GodsEyeTransitComponent {
  protected readonly transit = inject(GodsEyeTransit);
  protected readonly stop = inject(GodsEyeStop);
  protected readonly stopColor = MAP_INK.hatch;
  private readonly shortcuts = inject(LayerShortcuts);

  protected switchTransit(on: boolean): void {
    this.shortcuts.switched('scheduled:transit', on);
    this.transit.setEnabled(on);
  }

  protected readonly inView = computed(() => this.transit.cities().filter((c) => c.inView));

  protected readonly when = computed(() => {
    const date = this.transit.date();
    return date
      ? $localize`:Under the city transit switch; the date and time of the trains' clock it follows@@transit.panel.when:Scheduled on ${formatUtcDate(date)}:date: at ${this.transit.timeText()}:time:, on the trains' clock`
      : '';
  });

  protected readonly noneInView = computed(
    () =>
      $localize`:Under the city transit switch when no city with a timetable is in the map view@@transit.panel.noneInView:No city with a timetable is in view; move the map over one (cities with a timetable: ${formatNumber(this.transit.cities().length)}:count:).`,
  );

  protected readonly loadedText = computed(() => {
    const cities = this.transit.cities();
    const loaded = cities.filter((c) => c.state?.status === 'ready').length;
    return $localize`:How many cities' timetable files are loaded (each loads when it first comes into view)@@transit.panel.loaded:City timetables loaded: ${formatNumber(loaded)}:loaded: of ${formatNumber(cities.length)}:total:`;
  });

  /** Each mode of the index as the map draws it: its colour (the marker themes it) and its icon. */
  protected readonly legend = computed(() => {
    const modes = this.transit.modes();
    const colors = modeColors(modes);
    return modes.map((mode) => ({
      mode,
      name: modeName(mode),
      color: colors[mode],
      icon: thingIcon(mode),
    }));
  });

  /** The kinds of vehicles a city's timetable has, as icons beside its name (the legend below names them). */
  protected cityIcons(city: TransitCity): readonly IconName[] {
    return [...new Set(city.entry.modes.map(thingIcon).filter((icon) => icon !== null))];
  }

  protected cityStatus(city: TransitCity): string {
    const state = city.state;
    if (!state || state.status === 'loading') {
      return $localize`:A city's timetable file is loading@@transit.panel.cityLoading:loading…`;
    }
    if (state.status === 'failed') {
      return $localize`:A city's timetable file failed to load@@transit.panel.cityFailed:could not be loaded`;
    }
    // Just after midnight of the last day its last vehicles are still under way.
    if (city.outside && !city.vehicles) {
      return $localize`:The clock's date is outside a city's timetable validity@@transit.panel.cityOutside:no timetable on this date (valid ${formatUtcDate(city.entry.validFrom)}:from: – ${formatUtcDate(city.entry.validTo)}:to:)`;
    }
    const n = city.vehicles ?? 0;
    const text = formatNumber(n);
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Vehicles a city's timetable has under way now, plural form "one"@@transit.panel.vehiclesOne:${text}:count: vehicle under way`;
      case 'few':
        return $localize`:Vehicles a city's timetable has under way now, plural form "few" (Romanian 0, 2–19; unused in English)@@transit.panel.vehiclesFew:${text}:count: vehicles under way`;
      default:
        return $localize`:Vehicles a city's timetable has under way now, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@transit.panel.vehiclesOther:${text}:count: vehicles under way`;
    }
  }
}
