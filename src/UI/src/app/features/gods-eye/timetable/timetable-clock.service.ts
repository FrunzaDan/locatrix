import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import type { MapFeatureLayer } from '../../../shared/map/choropleth-map/choropleth-map.component';
import type { FeatureTableRow } from '../feature-table/feature-table.component';
import type { OverlayValue } from '../../../interfaces/catalog';
import type { TimetableArtifact } from '../../../interfaces/timetable';
import { CATEGORICAL } from '../../../core/theme/palette';
import { clampDate, clockText, zonedNow } from './timetable-clock';
import {
  isDrawn,
  scheduledTrains,
  ScheduledTrain,
  trainPoints,
  trainSegments,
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

const SUSPECT = $localize`:Map tooltip, a station position may be off@@timetable.clock.suspect:A station position here may be off (see the build report)`;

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
        noCard: true,
      },
    ];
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
    }
    this.enabled.set(on);
  }

  /** Back to the current date and time. */
  resetToNow(): void {
    this.now.set(new Date());
    this.chosenDate.set(null);
    this.chosenSeconds.set(null);
  }
}
