import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { IconName } from '../../../core/config/icons.constants';
import { CATEGORY_OTHER } from '../../../core/theme/palette';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { thingIcon } from '../../../shared/indicators/thing-icons';
import { MapMarkerComponent } from '../../../shared/map/map-marker/map-marker.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { playLabel } from '../timeline/timeline';
import { TimetableClock, TRAIN_COLOR } from '../timetable/timetable-clock.service';
import { GodsEyeTrainDay } from '../timetable/train-day/gods-eye-train-day.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';
import { aboutTimes, hasLongGap, kindTimeText, whyDoubtful } from '../transit/time-kinds';
import { modeColors, modeName } from '../transit/transit-map';
import { GodsEyeFollow } from './gods-eye-follow.service';
import { shareOfWay } from './vehicle-progress';

/**
 * Wave B (ADR-0074), agent B5: the card of a scheduled train or city vehicle: where the timetable puts it now, its next
 * stop, all its stops with their scheduled times (the ones passed muted), who runs it and the source, and "Follow",
 * which keeps it at the centre of the map while the clock moves. Scheduled, never live.
 */
@Component({
  selector: 'lx-gods-eye-vehicle-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatIconButton,
    IconComponent,
    MapMarkerComponent,
    SourceAttributionComponent,
  ],
  templateUrl: './gods-eye-vehicle-card.component.html',
  styleUrl: './gods-eye-vehicle-card.component.scss',
})
export class GodsEyeVehicleCardComponent {
  protected readonly follow = inject(GodsEyeFollow);
  private readonly catalog = inject(CatalogStore);
  private readonly transit = inject(GodsEyeTransit);
  protected readonly clock = inject(TimetableClock);
  protected readonly day = inject(GodsEyeTrainDay);
  private readonly panels = inject(GodsEyePanels);

  /** Closed by its button, which goes with it: focus needs another place. */
  readonly closed = output<void>();

  /** On a narrow screen the card stands where the timeline does: it then has the clock's play button. */
  protected readonly playable = computed(
    () => this.panels.narrow() && this.clock.timetable() !== null && !this.day.byHour(),
  );
  protected readonly playIcon = computed<IconName>(() =>
    this.clock.playing() ? 'pause' : 'play_arrow',
  );
  protected readonly playLabel = computed(() =>
    playLabel(this.clock.playing(), this.day.speedShown()),
  );

  protected readonly vehicle = computed(() => this.follow.selected());
  /** The kind of line the map has the vehicle on for at least a part of its run; null: straight lines only. */
  protected readonly line = computed(() => {
    const vehicle = this.vehicle();
    return vehicle?.stops.some((s) => s.track !== undefined) ? vehicle.kind : null;
  });
  protected readonly sources = computed(() => {
    const id = this.vehicle()?.sourceId;
    return [
      ...this.catalog.sources(id ? [id] : []),
      ...(this.line() === 'train' ? this.clock.trackSources() : []),
    ];
  });
  /** The mode in the reader's language ("Bus", "Tram"; a train says "Train"). */
  protected readonly modeText = computed(() => {
    const v = this.vehicle();
    if (!v) {
      return '';
    }
    return v.kind === 'transit'
      ? modeName(v.mode)
      : $localize`:Vehicle card, the mode of a scheduled train@@follow.card.modeTrain:Train`;
  });
  private readonly mode = computed(() => this.vehicle()?.mode);
  /** The vehicle as the map draws it: its mode's icon in its layer's colour (null: a plain point). */
  protected readonly modeIcon = computed(() => thingIcon(this.mode()));
  protected readonly modeColor = computed(() => {
    const mode = this.mode();
    return this.vehicle()?.kind === 'transit' && mode
      ? (modeColors(this.transit.modes())[mode] ?? CATEGORY_OTHER)
      : TRAIN_COLOR;
  });

  /** Where the timetable puts it: "At X", "Between X and Y", or why not. */
  protected readonly where = computed(() => {
    const p = this.follow.progress();
    if (!this.follow.running()) {
      return $localize`:Vehicle card, the vehicle's timetable has it not running at the clock's time@@follow.card.notRunning:Not running at this time`;
    }
    const where = p?.where;
    if (!where) {
      return '—';
    }
    return where.state === 'at'
      ? $localize`:Vehicle card, a scheduled vehicle standing at a stop@@follow.card.at:At ${where.stop.name}:stop:`
      : $localize`:Vehicle card, a scheduled vehicle between two stops@@follow.card.between:Between ${where.from.name}:from: and ${where.to.name}:to:`;
  });
  protected readonly next = computed(() => {
    const next = this.follow.progress()?.next;
    return next ? `${next.name}, ${kindTimeText(next.time, next.timeKind ?? 'given')}` : null;
  });
  /** No position: a stop of its run has none, so the map cannot place it. */
  protected readonly unplaced = computed(
    () => this.follow.running() && this.vehicle()?.position === null,
  );
  private readonly passed = computed(() => this.follow.progress()?.passed.length ?? 0);
  /** The row of the last stop passed, where the vehicle's mark stands on the line of stops; -1 before it runs. */
  protected readonly here = computed(() => (this.follow.running() ? this.passed() - 1 : -1));
  /** How far the mark is down to the next row, as the map has the vehicle between the two stops; null: no mark. */
  protected readonly way = computed(() => {
    const vehicle = this.vehicle();
    return vehicle ? shareOfWay(vehicle, this.follow.progress()?.where ?? null) : null;
  });
  /** Why some of its times say "about" (ADR-0116). */
  protected readonly aboutTimes = computed(() =>
    aboutTimes((this.vehicle()?.stops ?? []).map((s) => s.timeKind ?? 'given')),
  );
  /** Why its times may be wrong: a city trip with a step no city vehicle takes (ADR-0116). */
  protected readonly doubt = computed(() => {
    const vehicle = this.vehicle();
    return vehicle?.kind === 'transit' && hasLongGap(vehicle.stops.map((s) => s.time))
      ? whyDoubtful()
      : null;
  });
  protected close(): void {
    this.follow.clear();
    this.closed.emit();
  }

  protected readonly stops = computed(() => {
    const vehicle = this.vehicle();
    const passed = this.passed();
    return (vehicle?.stops ?? []).map((s, i) => ({
      name: s.name,
      time: kindTimeText(s.time, s.timeKind ?? 'given'),
      passed: i < passed,
    }));
  });
}
