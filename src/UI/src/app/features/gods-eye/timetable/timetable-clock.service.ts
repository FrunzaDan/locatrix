import { computed, inject, Injectable, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import type { MapFeatureLayer } from '../../../shared/map/choropleth-map/choropleth-map.component';
import type { FeatureTableRow } from '../feature-table/feature-table.component';
import type { ArtifactCredits, OverlayValue, SourceInfo } from '../../../interfaces/catalog';
import type { TimetableArtifact } from '../../../interfaces/timetable';
import { CATEGORICAL } from '../../../core/theme/palette';
import type { ScheduledVehicle } from './scheduled-vehicle';
import {
  addDays,
  clampDate,
  clockText,
  DAY_SECONDS,
  parseClockDate,
  zonedNow,
} from './timetable-clock';
import { reducedMotion } from '../../../shared/ui/motion';
import { licensedAttribution } from '../../../shared/map/attribution';
import { RailTracks } from './rail-tracks';
import {
  isDrawn,
  scheduledTrains,
  segmentsKey,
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

/** The last second of a date, where the clock stops. */
export const DAY_END = DAY_SECONDS - 1;

/** The trains' colour (a categorical slot: the trains carry no value, so no rating colour). */
export const TRAIN_COLOR = CATEGORICAL[6];

/** The zoom the trains show their icon from: fixed, as their number changes with the clock. */
const TRAIN_ICON_ZOOM = 7;

/**
 * A whole day played (ADR-0137): the clock moves at most this often, 15 times a second, so a day of about a minute and a
 * half redraws the trains some 1,440 times on any screen, and less often on a slow one.
 */
const DAY_STEP_MS = 66;
/** And at most this much real time at once: a page that was hidden goes on where it was, it does not skip hours. */
const DAY_LONGEST_MS = 250;
/** The same for any other play, whose steps are a second apart under reduced motion. */
const LONGEST_MS = 1500;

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
    p['track']
      ? $localize`:Map tooltip of the dashed line between two stops, drawn on the railway line@@timetable.clock.trackSegment:Railway line between ${p['from']}:from: and ${p['to']}:to:, as mapped in OpenStreetMap`
      : $localize`:Map tooltip of the straight dashed line between two stops@@timetable.clock.segment:Straight line between ${p['from']}:from: and ${p['to']}:to:, not the track`,
    NOT_LIVE,
  ];
}

/**
 * The timetable clock of God's Eye (ADR-0051): the country's published timetable (loaded on first need), the date and
 * time the user scrubs to, and the trains the timetable has under way then, as map layers and table rows, on the railway
 * tracks (ADR-0110) once those are loaded: they come after the timetable, and without them the trains run on straight
 * lines between their stops. Root-provided so the layer panel, the table view and the dossier share one clock. Scheduled, never live.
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
  /** The tracks, asked for once trains or a trip are first on the map; the departures of a place need none. */
  private readonly tracksWanted = signal(false);
  private readonly tracksFile = rxResource({
    params: () => {
      const country = this.catalog.country();
      return this.tracksWanted() && this.timetable() && country?.timetableTracks
        ? { country: country.code }
        : undefined;
    },
    stream: ({ params }) => this.dataSource.timetableTracks(params.country),
  });
  /** The published tracks, only when they were made for the timetable shown. */
  private readonly tracksRead = computed(() => {
    const file = this.tracksFile.hasValue() ? this.tracksFile.value() : undefined;
    return file && file.timetable === this.timetable()?.version ? file : null;
  });
  readonly tracks = computed(() => {
    const file = this.tracksRead();
    return file ? new RailTracks(file) : null;
  });

  /** Where the tracks come from; none until they are loaded. */
  readonly trackSources = computed(() => this.creditedSources(this.tracksRead()?.credits));
  /** Where all that is shown comes from: the timetables, the stations' positions and the tracks. */
  readonly sources = computed<SourceInfo[]>(() => {
    const own = this.creditedSources(this.timetable()?.credits);
    return [...own, ...this.trackSources().filter((s) => !own.some((o) => o.id === s.id))];
  });
  /** The tracks' credit on the map: each source and its licence, linked (ADR-0018). */
  readonly trackAttribution = computed(() =>
    this.trackSources()
      .map((s) => licensedAttribution(s.licence, [s]))
      .join(' · '),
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
    return this.enabled() && t && date
      ? scheduledTrains(t, date, this.seconds(), this.tracks())
      : [];
  });
  readonly drawnCount = computed(() => this.trains().filter(isDrawn).length);

  private readonly segmentsKey = computed(() => segmentsKey(this.trains()));
  /** The lines the trains are on: the same object until a train leaves for another one. */
  private readonly segments = computed(() => {
    this.segmentsKey();
    return untracked(() => trainSegments(this.trains()));
  });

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
        data: this.segments(),
        color: TRAIN_COLOR,
        describe: describeSegment,
        dashed: true,
        noCard: true,
        attribution: this.trackAttribution(),
      },
      {
        id: TIMETABLE_TRAINS_LAYER,
        kind: 'point',
        data: trainPoints(trains),
        color: TRAIN_COLOR,
        icon: 'train',
        iconZoom: TRAIN_ICON_ZOOM,
        headingBy: 'bearing',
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
    return t ? trainVehicles(this.trains(), t, TIMETABLE_TRAINS_LAYER, this.tracks()) : [];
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

  /** A file's sources, as the catalog has them (the reader's language, the logos), else as the file credits them. */
  private creditedSources(credits: ArtifactCredits | undefined): SourceInfo[] {
    return (credits?.sources ?? []).map((s) => this.catalog.sources([s.id])[0] ?? s);
  }

  /** Loads the file (once); the overlay and the dossier call it. */
  want(): void {
    this.wanted.set(true);
  }

  /** Loads the tracks too (once): something is drawn along them. */
  wantTracks(): void {
    this.want();
    this.tracksWanted.set(true);
  }

  /**
   * A list of trains opens: while the reader has chosen no time and the clock does not play, "now" is the current time
   * again, not the one the page was opened at.
   */
  refreshNow(): void {
    if (!untracked(this.playing) && untracked(this.chosenSeconds) === null) {
      this.now.set(new Date());
    }
  }

  /** The date of a date field: a half-typed one (each key can give a date) or one outside the timetable is not taken. */
  chooseDate(value: string): void {
    const t = this.timetable();
    const date = parseClockDate(value);
    if (t && date && t.validFrom <= date && date <= t.validTo) {
      this.chosenDate.set(date);
    }
  }

  setEnabled(on: boolean): void {
    if (on) {
      this.wantTracks();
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
   * transit (`pause`). `oneDay` stops at the end of the date shown, and bounds the map's work (`DAY_STEP_MS`).
   */
  play(speed = 60, oneDay = false): void {
    this.stop();
    if (!this.timetable() || speed <= 0) {
      return;
    }
    this.chosenDate.set(this.date());
    this.chosenSeconds.set(this.seconds());
    this.speed.set(speed);
    let last = performance.now();
    const advance = (now: number): void => {
      const passed = now - last;
      if (oneDay && passed < DAY_STEP_MS) {
        return;
      }
      last = now;
      const taken = Math.min(passed, oneDay ? DAY_LONGEST_MS : LONGEST_MS);
      this.advance((taken / 1000) * this.speed(), oneDay);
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

  /**
   * Moves the clock by schedule seconds (from the date and time shown), across midnight; stops at the validity's end, or
   * at the date's (`oneDay`).
   */
  advance(by: number, oneDay = false): void {
    const t = this.timetable();
    const date = this.date();
    if (!t || !date || by <= 0) {
      return;
    }
    let seconds = this.seconds() + by;
    let day = date;
    while (seconds >= 86400) {
      const next = addDays(day, 1);
      if (oneDay || next > t.validTo) {
        this.chosenSeconds.set(DAY_END);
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
