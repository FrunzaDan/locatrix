import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import type { MapFeatureLayer } from '../../../shared/map/choropleth-map/choropleth-map.component';
import type { FeatureTableRow } from '../feature-table/feature-table.component';
import type { OverlayValue } from '../../../interfaces/catalog';
import type { TimetableArtifact } from '../../../interfaces/timetable';
import { CATEGORICAL } from '../../../core/theme/palette';
import type { ScheduledVehicle } from './scheduled-vehicle';
import { addDays, clampDate, clockText, zonedNow } from './timetable-clock';
import { reducedMotion } from '../../../shared/ui/motion';
import {
  isDrawn,
  scheduledTrains,
  ScheduledTrain,
  trainPoints,
  trainSegments,
  trainVehicles,
} from './timetable-map';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';

/** Map layer ids of the scheduled trains (no catalog overlay has them). */
export const TIMETABLE_TRAINS_LAYER = 'timetable-trains';
export const TIMETABLE_SEGMENTS_LAYER = 'timetable-segments';

/** The trains' colour (a categorical slot: the trains carry no value, so no rating colour). */
export const TRAIN_COLOR = CATEGORICAL[6];

/** Said under every train's name in the map tooltip. */
const NOT_LIVE = $localize`:Map tooltip line of a scheduled train@@timetable.clock.notLive:Scheduled position from the timetable, not live`;

const SUSPECT = $localize`:Map tooltip, a station position may be off@@timetable.clock.suspect:A station position here may be off (see the update report)`;

function describeTrain(p: Readonly<Record<string, OverlayValue>>): readonly string[] {
  const where =
    p['state'] === 'at'
      ? $localize`:Map tooltip, a scheduled train standing at a stop@@timetable.clock.atStop:Scheduled at ${p['from']}:station:`
      : $localize`:Map tooltip, a scheduled train between two stops@@timetable.clock.betweenStops:Scheduled between ${p['from']}:from: and ${p['to']}:to:`;
  return [
    where,
    $localize`:Map tooltip, the train's last stop@@timetable.clock.destination:To ${p['destination']}:station:`,
    String(p['operator'] ?? ''),
    ...(p['suspect'] ? [SUSPECT] : []),
    NOT_LIVE,
  ];
}

function describeSegment(p: Readonly<Record<string, OverlayValue>>): readonly string[] {
  return [
    $localize`:Map tooltip of the straight dashed line between two stops@@timetable.clock.segment:Straight line between ${p['from']}:from: and ${p['to']}:to:, not the track`,
    NOT_LIVE,
  ];
}

/**
 * The timetable clock of God's Eye (ADR-0051): the country's published timetable (loaded on first need), the date and
 * time the user scrubs to, and the trains the timetable has under way then, as map layers and table rows. Root-provided
 * so the layer panel, the table view and the dossier share one clock. Scheduled, never live.
 */
@Injectable({ providedIn: 'root' })
export class TimetableClock {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);

  /** "Scheduled trains" is on in the overlays. */
  readonly enabled = signal(false);
  /** The city transit is on and moves on this clock too: switching the trains off then does not pause it. */
  readonly shared = signal(false);
  /** Something wants the file (the overlay, or a dossier asking for departures). */
  private readonly wanted = signal(false);
  /** The date the user chose (`yyyy-MM-dd`); null = today in the timetable's zone, within its validity. */
  readonly chosenDate = signal<string | null>(null);
  /** Seconds after midnight the user chose; null = now in the timetable's zone. */
  readonly chosenSeconds = signal<number | null>(null);
  /** The instant "now" is read from; replaced in tests. */
  readonly now = signal(new Date());

  /** Whether the country publishes a timetable. */
  readonly available = computed(() => !!this.catalog.country()?.timetable);

  private readonly file = rxResource({
    params: () =>
      this.wanted() && this.available() ? { country: this.catalog.country()!.code } : undefined,
    stream: ({ params }) => (params ? this.dataSource.timetable(params.country) : of(null)),
  });

  readonly timetable = computed<TimetableArtifact | null>(() =>
    this.file.hasValue() ? (this.file.value() ?? null) : null,
  );
  readonly loading = computed(() => this.file.isLoading());
  readonly failed = computed(() => !!this.file.error());

  /** Today and now in the timetable's zone. */
  readonly zonedNow = computed(() => {
    const t = this.timetable();
    return t ? zonedNow(this.now(), t.timeZone) : null;
  });

  /** The clock's date: the chosen one, else today, kept within the timetable's validity. */
  readonly date = computed(() => {
    const t = this.timetable();
    if (!t) {
      return null;
    }
    return clampDate(this.chosenDate() ?? this.zonedNow()!.date, t.validFrom, t.validTo);
  });

  /** Whether today is outside the timetable's validity (the date then starts at its nearest end). */
  readonly todayOutside = computed(() => {
    const t = this.timetable();
    const today = this.zonedNow()?.date;
    return !!t && !!today && (today < t.validFrom || today > t.validTo);
  });

  readonly seconds = computed(() => this.chosenSeconds() ?? this.zonedNow()?.seconds ?? 0);
  readonly timeText = computed(() => clockText(this.seconds()));

  /** The trains under way at the clock's date and time, while the overlay is on. */
  readonly trains = computed<ScheduledTrain[]>(() => {
    const t = this.timetable();
    const date = this.date();
    return this.enabled() && t && date ? scheduledTrains(t, date, this.seconds()) : [];
  });
  readonly drawnCount = computed(() => this.trains().filter(isDrawn).length);

  /** The dashed segments under the train points; empty while off. */
  readonly layers = computed<MapFeatureLayer[]>(() => {
    if (!this.enabled() || !this.timetable()) {
      return [];
    }
    const trains = this.trains();
    return [
      {
        id: TIMETABLE_SEGMENTS_LAYER,
        kind: 'line',
        data: trainSegments(trains),
        color: TRAIN_COLOR,
        describe: describeSegment,
        dashed: true,
        noCard: true,
      },
      {
        id: TIMETABLE_TRAINS_LAYER,
        kind: 'point',
        data: trainPoints(trains),
        color: TRAIN_COLOR,
        describe: describeTrain,
      },
    ];
  });

  /**
   * The trains as vehicles for the follow card (stops are read when the card asks). Clicking a train point selects it
   * (`GodsEyeFollow`), so its layer has no feature card.
   */
  readonly vehicles = computed<ScheduledVehicle[]>(() => {
    const t = this.timetable();
    return t ? trainVehicles(this.trains(), t, TIMETABLE_TRAINS_LAYER) : [];
  });

  /** The trains as table rows: train, operator, where the timetable puts it, destination. */
  readonly rows = computed<FeatureTableRow[]>(() =>
    this.trains().map((t) => ({
      id: t.id,
      name: t.label,
      cells: [
        t.operator,
        !t.position
          ? '—'
          : t.position.state === 'at'
            ? $localize`:Table cell, a scheduled train standing at a stop@@timetable.table.atStop:At ${t.position.from.name}:station:`
            : $localize`:Table cell, a scheduled train between two stops@@timetable.table.betweenStops:Between ${t.position.from.name}:from: and ${t.position.to.name}:to:`,
        t.destination.name,
        isDrawn(t)
          ? $localize`:Table cell, the train is drawn on the map@@timetable.table.drawn:Yes`
          : $localize`:Table cell, the train is not drawn because a station has no position@@timetable.table.notDrawn:No (a station has no position)`,
      ],
    })),
  );

  /** Loads the file (once); the overlay and the dossier call it. */
  want(): void {
    this.wanted.set(true);
  }

  setEnabled(on: boolean): void {
    if (on) {
      this.want();
      this.now.set(new Date());
    } else if (!this.shared()) {
      // Nothing moves on the clock any more.
      this.pause();
    }
    this.enabled.set(on);
  }

  // ── Playing the clock (wave B, ADR-0074): the trains and the city transit move while it runs ──

  /** Schedule seconds per real second while playing; 0 = paused. */
  readonly speed = signal(0);
  readonly playing = computed(() => this.speed() > 0);
  /** Under reduced motion the clock moves once a second (positions jump), else every frame (they glide). */
  readonly stepped = signal(reducedMotion());
  private frame: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  /**
   * Runs the clock from the time shown at `speed` (×60: an hour a minute). Past midnight it goes on into the next date
   * while the timetable is valid, then stops at its last day's end. Stops by itself when nothing shows the trains or the
   * transit (`pause`).
   */
  play(speed = 60): void {
    this.stop();
    if (!this.timetable() || speed <= 0) {
      return;
    }
    this.chosenDate.set(this.date());
    this.chosenSeconds.set(this.seconds());
    this.speed.set(speed);
    let last = performance.now();
    const advance = (now: number): void => {
      this.advance(((now - last) / 1000) * this.speed());
      last = now;
    };
    if (this.stepped()) {
      this.timer = setInterval(() => advance(performance.now()), 1000);
    } else {
      const tick = (now: number): void => {
        advance(now);
        if (this.playing()) {
          this.frame = requestAnimationFrame(tick);
        }
      };
      this.frame = requestAnimationFrame(tick);
    }
  }

  pause(): void {
    this.stop();
    this.speed.set(0);
  }

  /** Moves the clock by schedule seconds (from the date and time shown), across midnight; stops at the validity's end. */
  advance(by: number): void {
    const t = this.timetable();
    const date = this.date();
    if (!t || !date || by <= 0) {
      return;
    }
    let seconds = this.seconds() + by;
    let day = date;
    while (seconds >= 86400) {
      const next = addDays(day, 1);
      if (next > t.validTo) {
        this.chosenSeconds.set(86399);
        this.pause();
        return;
      }
      day = next;
      seconds -= 86400;
    }
    this.chosenDate.set(day);
    this.chosenSeconds.set(seconds);
  }

  private stop(): void {
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Back to the current date and time. */
  resetToNow(): void {
    this.pause();
    this.now.set(new Date());
    this.chosenDate.set(null);
    this.chosenSeconds.set(null);
  }
}
