import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import { IconName } from '../../../core/config/icons.constants';
import { formatNumber, formatPeriod, formatUtcDate } from '../../../core/i18n/format';
import { windowLabel } from '../../../shared/live/live-summary';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { PeriodPlayerComponent } from '../../../shared/ui/period-player/period-player.component';
import { LiveMode } from '../live/gods-eye-live.component';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { GodsEyeLiveLayers } from '../gods-eye-live-layers.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyeValues } from '../gods-eye-values.service';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { clockText, DAY_SECONDS } from '../timetable/timetable-clock';
import { GodsEyeTrainDayComponent } from '../timetable/train-day/gods-eye-train-day.component';
import { GodsEyeTrainDay } from '../timetable/train-day/gods-eye-train-day.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';
import {
  applicableSections,
  CLOCK_SPEEDS,
  isSection,
  liveWindows,
  openSection,
  speedChoice,
  TimelineSection,
} from './timeline';

/** The section open in this tab (sessionStorage; nothing else is stored). */
const STORAGE_KEY = 'lx-gods-eye-timeline';
/** The clock slider's step: one minute. */
const STEP_SECONDS = 60;
/** Each of `CLOCK_SPEEDS` in words. */
const SPEED_LABELS: Readonly<Record<number, string>> = {
  60: $localize`:Meaning of the scheduled clock's speed ×60@@timeline.clock.speed60:One hour of the timetable each minute`,
  300: $localize`:Meaning of the scheduled clock's speed ×300@@timeline.clock.speed300:Five hours of the timetable each minute`,
  900: $localize`:Meaning of the scheduled clock's speed ×900@@timeline.clock.speed900:Fifteen hours of the timetable each minute`,
};

/**
 * One timeline bar along the bottom of God's Eye (wave B, ADR-0074), for every kind of time on the map, each section
 * shown only while it applies: **Period** (the fill's periods: the period player, its loading of the years ahead, the
 * level held while it plays, step only under reduced motion), **Clock** (while scheduled trains or city transit are on:
 * the shared `TimetableClock`'s date within the timetable's validity, a 24-hour slider, Now, Play ×60, ×300 or ×900,
 * Pause, "Play the whole day" (ADR-0137), the time as text and the chip "Scheduled, not live") and **Live** (while a live layer is on: History | Now and
 * the window). With more than one, a switch picks the section shown (remembered for the tab); a section switched on
 * opens. The panel keeps the choices (the Period select, the switches); these controls are no longer there.
 *
 * Screen readers hear the clock start and stop (with the time it stopped at) and the period when a play pauses, never
 * each frame or each minute while it plays.
 */
@Component({
  selector: 'lx-gods-eye-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButton,
    MatIconButton,
    MatButtonToggleModule,
    MatSlider,
    MatSliderThumb,
    IconComponent,
    GodsEyeTrainDayComponent,
    PeriodPlayerComponent,
  ],
  host: {
    '[class.beside-panel]': 'beside() === "panel"',
    '[class.beside-table]': 'beside() === "table"',
    '[class.beside-legend]': 'beside() === "legend"',
  },
  templateUrl: './gods-eye-timeline.component.html',
  styleUrl: './gods-eye-timeline.component.scss',
})
export class GodsEyeTimelineComponent {
  protected readonly values = inject(GodsEyeValues);
  private readonly choice = inject(GodsEyeLayerChoice);
  protected readonly clock = inject(TimetableClock);
  protected readonly day = inject(GodsEyeTrainDay);
  private readonly transit = inject(GodsEyeTransit);
  protected readonly liveLayers = inject(GodsEyeLiveLayers);
  private readonly panels = inject(GodsEyePanels);

  /** The bar while it shows: its measured height tells the page how much of the map's bottom it takes. */
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');

  /** The period player started (true) or paused or stopped (false); the page holds the level filled while it plays. */
  readonly periodPlaying = output<boolean>();

  // ── Which sections apply and which one is open ──

  /** An indicator colours the map: its period is the time of the fill (the player shows with two or more). */
  private readonly periodApplies = computed(
    () => !!this.choice.option() && this.values.periods().length > 0,
  );
  private readonly clockApplies = computed(
    () =>
      (this.clock.enabled() || this.transit.enabled()) &&
      this.clock.available() &&
      (this.clock.date() !== null || this.clock.loading()),
  );
  private readonly liveApplies = computed(() => this.liveLayers.service.views().length > 0);

  protected readonly applicable = computed(
    () =>
      applicableSections({
        periods: this.periodApplies(),
        clock: this.clockApplies(),
        live: this.liveApplies(),
      }),
    { equal: (a, b) => a.join() === b.join() },
  );

  /** The section open: one just switched on, else the one open before, else the tab's remembered one (`openSection`). */
  private readonly chosen = linkedSignal<readonly TimelineSection[], TimelineSection | null>({
    source: this.applicable,
    computation: (applicable, previous) =>
      openSection(
        applicable,
        previous ? previous.source : null,
        previous ? previous.value : storedSection(),
      ),
  });
  /** The chosen section while it applies; until then (a remembered or linked one still loading) the most specific. */
  protected readonly open = computed(() => {
    const chosen = this.chosen();
    const applicable = this.applicable();
    if (chosen && applicable.includes(chosen)) {
      return chosen;
    }
    return applicable.length > 0 ? applicable[applicable.length - 1] : null;
  });

  /** What the bar keeps clear of on the left: the layer panel, the table view, or the floating legend. */
  protected readonly beside = computed<'panel' | 'table' | 'legend' | null>(() =>
    this.panels.tableOpen()
      ? 'table'
      : this.panels.panelOpen()
        ? 'panel'
        : this.choice.option()
          ? 'legend'
          : null,
  );

  protected readonly sectionLabels: Readonly<Record<TimelineSection, string>> = {
    period: $localize`:Timeline bar section, the periods of the indicator colouring the map@@timeline.section.period:Period`,
    clock: $localize`:Timeline bar section, the clock of the scheduled trains and city transit@@timeline.section.clock:Scheduled clock`,
    live: $localize`:Timeline bar section, the live layers' time window@@timeline.section.live:Live`,
  };

  // ── Period ──

  protected readonly periodText = computed(() => formatPeriod(this.values.selectedPeriod()));

  // ── Clock ──

  protected readonly maxSeconds = DAY_SECONDS - STEP_SECONDS;
  protected readonly step = STEP_SECONDS;
  protected readonly speeds = CLOCK_SPEEDS;
  /** The speed Play starts at (the one picked last). */
  protected readonly speed = signal(CLOCK_SPEEDS[0]);
  /** The speed the choice shows: the clock's while it plays (started elsewhere, maybe), else the one Play starts at. */
  protected readonly speedShown = computed(() =>
    this.clock.playing() ? this.clock.speed() : this.day.active() ? this.day.speed() : this.speed(),
  );
  protected readonly dateText = computed(() => {
    const date = this.clock.date();
    return date ? formatUtcDate(date) : '';
  });
  /** The slider's value as a time of day ("08:01"): Material sets `aria-valuetext` from it, not from the input's attribute. */
  protected readonly clockText = clockText;
  protected readonly sliderLabel = $localize`:Accessible name of the time slider of the scheduled trains@@timetable.panel.timeLabel:Time of day of the scheduled trains`;
  protected readonly playIcon = computed<IconName>(() =>
    this.clock.playing() ? 'pause' : 'play_arrow',
  );
  protected readonly playLabel = computed(() =>
    this.clock.playing()
      ? $localize`:Timeline bar button that pauses the scheduled clock@@timeline.clock.pause:Pause the scheduled clock`
      : $localize`:Timeline bar button that plays the scheduled clock; speed is e.g. ×60@@timeline.clock.play:Play the scheduled clock at ${this.speedText(this.speedShown())}:speed:`,
  );

  // ── Live ──

  protected readonly windows = computed(() =>
    liveWindows(this.liveLayers.service.views().map((v) => v.info)),
  );
  protected readonly liveWindow = computed(
    () => this.liveLayers.service.views()[0]?.window ?? null,
  );
  protected readonly windowLabel = windowLabel;

  /** Said once by the bar's polite region: the clock starting or stopping, never while it runs. */
  protected readonly announcement = signal('');

  constructor() {
    effect((onCleanup) => {
      const bar = this.bar()?.nativeElement;
      const height = this.panels.timelineHeight;
      if (!bar || typeof ResizeObserver === 'undefined') {
        untracked(() => height.set(0));
        return;
      }
      const sizes = new ResizeObserver(() => height.set(bar.offsetHeight));
      sizes.observe(bar);
      onCleanup(() => sizes.disconnect());
    });
    // The section open is remembered for the tab (a reload opens it again), whether picked or opened by a switch.
    effect(() => {
      const open = this.open();
      if (open) {
        storeSection(open);
      }
    });
    // The whole day played opens the clock, whatever the bar showed.
    effect(() => {
      if (this.day.active()) {
        untracked(() => this.chosen.set('clock'));
      }
    });
    // The clock started or stopped (here, a key, the end of the validity, the trains switched off): said once.
    let wasPlaying: boolean | null = null;
    effect(() => {
      const playing = this.clock.playing();
      untracked(() => {
        if (wasPlaying !== null && playing !== wasPlaying) {
          this.announcement.set(
            playing
              ? $localize`:Said by a screen reader when the scheduled clock starts; speed is e.g. ×60@@timeline.clock.started:Scheduled clock playing at ${this.speedText(this.clock.speed())}:speed:`
              : $localize`:Said by a screen reader when the scheduled clock stops, with the date and time it shows@@timeline.clock.stopped:Scheduled clock paused at ${this.dateText()}:date:, ${this.clock.timeText()}:time:`,
          );
        }
        wasPlaying = playing;
      });
    });
  }

  protected choose(section: TimelineSection): void {
    this.chosen.set(section);
  }

  protected onPeriodPlaying(playing: boolean): void {
    this.periodPlaying.emit(playing);
  }

  /** "×60". */
  protected speedText(speed: number): string {
    return `×${formatNumber(speed)}`;
  }

  /** A speed in words, the speed button's tooltip and accessible description. */
  protected speedLabel(speed: number): string {
    return SPEED_LABELS[speed] ?? this.speedText(speed);
  }

  protected onDate(value: string): void {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      this.clock.chosenDate.set(value);
    }
  }

  /** The slider moved: the clock stops there. */
  protected onTime(seconds: number): void {
    this.clock.pause();
    this.clock.chosenSeconds.set(seconds);
  }

  protected togglePlay(): void {
    if (this.day.byHour()) {
      this.day.stepHour(true);
    } else if (this.day.active()) {
      this.day.togglePlay();
    } else if (this.clock.playing()) {
      this.clock.pause();
    } else {
      this.clock.play(this.speed());
    }
  }

  /** A speed picked: it plays at once at that speed while the clock runs, else it is the one Play starts at. */
  protected setSpeed(speed: number): void {
    if (this.day.active()) {
      this.day.setSpeed(speedChoice(speed));
      return;
    }
    this.speed.set(speedChoice(speed));
    if (this.clock.playing()) {
      this.clock.play(this.speed());
    }
  }

  protected now(): void {
    this.clock.resetToNow();
  }

  /** Space anywhere in the clock section but on a button or a field plays or pauses (a button keeps its own Space). */
  protected onClockKey(event: KeyboardEvent): void {
    if (event.key !== ' ') {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('button, input:not([matSliderThumb]), select, textarea')) {
      return;
    }
    event.preventDefault();
    if (!event.repeat) {
      this.togglePlay();
    }
  }

  protected setMode(mode: LiveMode): void {
    this.liveLayers.setLiveMode(mode);
  }

  protected setWindow(window: string): void {
    this.liveLayers.setLiveWindow(window);
  }
}

function storedSection(): TimelineSection | null {
  try {
    const value =
      typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(STORAGE_KEY);
    return isSection(value) ? value : null;
  } catch {
    return null;
  }
}

function storeSection(section: TimelineSection): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, section);
  } catch {
    // Storage refused (private mode): the choice holds for this page only.
  }
}
