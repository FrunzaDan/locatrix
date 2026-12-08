import { modeName } from '../transit/transit-map';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { clockText } from '../timetable/timetable-clock';
import { GodsEyeFollow } from './gods-eye-follow.service';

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
    SourceChipComponent,
    SourceAttributionComponent,
  ],
  templateUrl: './gods-eye-vehicle-card.component.html',
  styleUrl: './gods-eye-vehicle-card.component.scss',
})
export class GodsEyeVehicleCardComponent {
  protected readonly follow = inject(GodsEyeFollow);
  private readonly catalog = inject(CatalogStore);
  protected readonly clock = inject(TimetableClock);

  protected readonly vehicle = computed(() => this.follow.selected());
  protected readonly sources = computed(() => {
    const id = this.vehicle()?.sourceId;
    return this.catalog.sources(id ? [id] : []);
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
  protected readonly modeIcon = computed(() =>
    this.vehicle()?.kind === 'train' ? 'train' : 'directions_bus',
  );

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
    return next ? `${next.name}, ${clockText(next.time)}` : null;
  });
  /** No position: a stop of its run has none, so the map cannot place it. */
  protected readonly unplaced = computed(
    () => this.follow.running() && this.vehicle()?.position === null,
  );
  protected readonly stops = computed(() => {
    const vehicle = this.vehicle();
    const passed = this.follow.progress()?.passed.length ?? 0;
    return (vehicle?.stops ?? []).map((s, i) => ({
      name: s.name,
      time: clockText(s.time),
      passed: i < passed,
    }));
  });
}
