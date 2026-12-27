import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { periodPosition } from '../../map/map-motion';
import { Subscription } from 'rxjs';
import { MatIconButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../../core/config/icons.constants';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import {
  nextFrame,
  PLAY_CAP,
  PLAY_SPEEDS,
  playRange,
  PlayScale,
  PlaySpeed,
  stepPeriod,
} from '../../analytics/period-range';
import type { PlayEvent, PlayPrepare } from './period-play';

type Mode = 'idle' | 'loading' | 'playing' | 'paused';

/** A play under way: its frames (oldest first) and the one colour scale over them. */
interface Session {
  readonly frames: readonly string[];
  readonly scale: PlayScale;
  readonly stoppedAt: string | null;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
let nextId = 0;

/**
 * Play through time (wave 11, agent H; roadmap D5): steps the page's period through `periods`, oldest to newest, next
 * to the period select of Explore and God's Eye (it emits into the same signal the select writes, so the URL keeps
 * only the period shown and a link never plays by itself).
 *
 * Play loads the years ahead first (`prepare`, the page's `periodPlay()` loader, with a progress text and a cap), then
 * emits one colour scale over the whole range (`scaleChange`, owner question 3) and the frames. The scale holds while
 * the play is under way, paused or at its end, so the colours never jump between frames; it is cleared (null) as soon
 * as the period, the indicator, the level or the values view change from outside the player, and a still map reads
 * as before. Keys while the player has focus: Space plays or pauses, ← and → step. Under reduced motion it never
 * plays by itself: step only. A shared component: it injects no services.
 */
@Component({
  selector: 'lx-period-player',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [MatIconButton, MatFormFieldModule, MatSelectModule, IconComponent],
  templateUrl: './period-player.component.html',
  styleUrl: './period-player.component.scss',
  host: { '[class.compact]': 'compact()' },
})
export class PeriodPlayerComponent {
  /** The periods to play, as the period select lists them (latest first). */
  readonly periods = input.required<readonly string[]>();
  /** One line high, for a bar over a map: what the player says stands beside the buttons, and takes no room when silent. */
  readonly compact = input(false);
  /** The period shown. */
  readonly period = input<string | undefined>(undefined);
  /** Loads a range before it plays (`periodPlay()`); null: nothing to play (no indicator). */
  readonly prepare = input<PlayPrepare | null>(null);
  /** While the page loads the period shown: the next frame waits for it. */
  readonly busy = input(false);
  /** Why play is off here (God's Eye comparing two indicators); steps still work. */
  readonly disabledReason = input<string | null>(null);
  /** Whether a play fixes the colours (and says so under the buttons); false for an overlay by year (ADR-0045). */
  readonly fixesColours = input(true);
  /**
   * Whether each period a play shows is said to screen readers (true), or only the start, the end and the period where
   * the reader pauses (false: God's Eye's timeline, where nothing chatters while it plays). Steps are always said.
   */
  readonly announceEachPeriod = input(true);
  /** True while the page cannot be seen (scrolled away, another tab shown): a play pauses and does not run on. */
  readonly suspended = input(false);
  readonly periodChange = output<string>();
  /** The colour scale over the range played; null when the page's own classes apply again. */
  readonly scaleChange = output<PlayScale | null>();
  /** True while a play runs (loading its years or playing), false once it is paused or stopped. */
  readonly playingChange = output<boolean>();

  protected readonly id = `lx-period-player-${nextId++}`;
  protected readonly playLabel = $localize`:Period player button that plays the periods one after the other@@time.player.play:Play through the periods`;
  protected readonly pauseLabel = $localize`:Period player button that pauses the play@@time.player.pause:Pause`;
  protected readonly speeds: readonly { readonly value: PlaySpeed; readonly label: string }[] = [
    {
      value: 'slow',
      label: $localize`:Option of the period player's speed, one period every two seconds@@time.player.slow:Slow`,
    },
    {
      value: 'normal',
      label: $localize`:Option of the period player's speed, one period a second@@time.player.normal:Normal`,
    },
    {
      value: 'fast',
      label: $localize`:Option of the period player's speed, two periods a second@@time.player.fast:Fast`,
    },
  ];

  protected readonly mode = signal<Mode>('idle');
  protected readonly speed = signal<PlaySpeed>('normal');
  protected readonly loop = signal(false);
  private readonly session = signal<Session | null>(null);
  private readonly progress = signal<{ readonly loaded: number; readonly total: number } | null>(
    null,
  );
  private readonly notice = signal<string | null>(null);
  /** What the polite live region says: the period shown, the loading, a stop. */
  protected readonly announcement = signal('');

  private readonly motionQuery =
    typeof window !== 'undefined' ? window.matchMedia?.(REDUCED_MOTION) : undefined;
  /** `prefers-reduced-motion: reduce`: no autoplay, step only. */
  protected readonly reducedMotion = signal(this.motionQuery?.matches ?? false);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private loading: Subscription | undefined;
  /** The last period this player emitted: any other period shown came from outside and ends the play. */
  private emitted: string | undefined;

  protected readonly playing = computed(
    () => this.mode() === 'playing' || this.mode() === 'loading',
  );
  protected readonly playIcon = computed<IconName>(() => (this.playing() ? 'pause' : 'play_arrow'));
  protected readonly canPlay = computed(
    () => !!this.prepare() && !this.disabledReason() && this.periods().length > 1,
  );
  /** Space plays or pauses; where it cannot, the focused button keeps it. */
  protected readonly spacePlays = computed(() => this.canPlay() && !this.reducedMotion());
  /** The periods the steps go through: the frames of a play under way, else every period. */
  private readonly stepPeriods = computed(() => {
    const session = this.session();
    return session ? [...session.frames].reverse() : this.periods();
  });
  protected readonly canStepBack = computed(() => this.stepTo(-1) !== undefined);
  protected readonly canStepForward = computed(() => this.stepTo(1) !== undefined);

  /**
   * How far along (0–1) the loading of the years or the play is, for the thin bar under the buttons; null when
   * neither runs. A play counts the frame shown among its frames.
   */
  protected readonly progressRatio = computed<number | null>(() => {
    const progress = this.progress();
    if (progress) {
      return progress.total > 0 ? Math.max(0.02, progress.loaded / progress.total) : 0.02;
    }
    const session = this.session();
    if (!session) {
      return null;
    }
    const at = session.frames.indexOf(this.period() ?? '');
    return at < 0 ? null : (at + 1) / session.frames.length;
  });

  /**
   * Where the period shown sits among every period (0 the oldest, 1 the newest) while nothing plays or loads: the track
   * fills up to it and a dot marks it, gliding as the period changes (UX wave 2). Wrapped so 0 still draws.
   */
  protected readonly position = computed<{ readonly share: number } | null>(() => {
    const share = periodPosition(this.periods(), this.period());
    return share === null ? null : { share };
  });

  /** The line under the buttons: a notice, the loading, the range whose colours are fixed, or why it only steps. */
  protected readonly status = computed(() => {
    const notice = this.notice();
    if (notice) {
      return notice;
    }
    const progress = this.progress();
    if (progress) {
      const loaded = formatNumber(progress.loaded);
      const total = formatNumber(progress.total);
      return $localize`:Under the period player while it loads the years it will play@@time.player.loading:Loading the years to play: ${loaded}:loaded: of ${total}:total:…`;
    }
    const session = this.session();
    if (session && this.fixesColours()) {
      const range = `${formatPeriod(session.scale.from)}–${formatPeriod(session.scale.to)}`;
      return $localize`:Under the period player while a play holds one colour scale; range is e.g. 2015–2024@@time.player.fixed:Colours fixed over ${range}:range:`;
    }
    if (this.disabledReason()) {
      return this.disabledReason();
    }
    return this.reducedMotion()
      ? $localize`:Under the period player when the system asks for reduced motion@@time.player.reducedMotion:Reduced motion: step through the periods.`
      : '';
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const onMotion = (event: MediaQueryListEvent) => {
      this.reducedMotion.set(event.matches);
      if (event.matches) {
        this.pause();
      }
    };
    this.motionQuery?.addEventListener?.('change', onMotion);
    // A hidden browser tab pauses a play (timers there run late and the reader sees nothing).
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        this.pause();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    effect(() => {
      if (this.suspended()) {
        untracked(() => this.pause());
      }
    });
    destroyRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      this.motionQuery?.removeEventListener?.('change', onMotion);
      this.clearTimer();
      this.loading?.unsubscribe();
    });

    // The page may hold what a play depends on while it runs (God's Eye holds its level).
    let wasPlaying = false;
    effect(() => {
      const playing = this.playing();
      if (playing !== wasPlaying) {
        wasPlaying = playing;
        untracked(() => this.playingChange.emit(playing));
      }
    });
    // A period chosen outside the player (the select, a link) ends the play and its fixed scale.
    effect(() => {
      const period = this.period();
      untracked(() => {
        if ((this.session() || this.mode() === 'loading') && period !== this.emitted) {
          this.stop();
        }
      });
    });
    // So does another indicator, level, set of periods or values view, or play being turned off.
    const subjectKey = computed(() => this.periods().join());
    effect(() => {
      subjectKey();
      this.prepare();
      const off = !!this.disabledReason();
      untracked(() => {
        if (this.session() || this.mode() === 'loading' || off) {
          this.stop();
        }
      });
    });
  }

  protected toggle(): void {
    if (this.playing()) {
      this.pause();
    } else {
      this.play();
    }
  }

  protected play(): void {
    const prepare = this.prepare();
    if (!prepare || !this.canPlay() || this.reducedMotion()) {
      return;
    }
    const session = this.session();
    const current = this.emitted ?? this.period();
    if (session && this.mode() === 'paused') {
      const atEnd = current === session.frames.at(-1);
      if (!atEnd) {
        this.mode.set('playing');
        this.notice.set(null);
        this.schedule();
        return;
      }
      if (!session.stoppedAt) {
        // Played to the end: again from the first frame, with the same scale.
        this.mode.set('playing');
        this.notice.set(null);
        this.show(session.frames[0]);
        this.schedule();
        return;
      }
      // Stopped at the cap: go on from the period shown, with a new range and scale.
    }
    this.start(prepare, playRange(this.periods(), this.period()));
  }

  /** Pauses a play (its scale stays), or cancels the loading before one. */
  protected pause(): void {
    this.clearTimer();
    if (this.mode() === 'playing') {
      this.mode.set('paused');
      if (!this.announceEachPeriod()) {
        this.announcement.set(formatPeriod(this.emitted ?? this.period()));
      }
    } else if (this.mode() === 'loading') {
      this.loading?.unsubscribe();
      this.progress.set(null);
      this.mode.set(this.session() ? 'paused' : 'idle');
    }
  }

  /** One period back (`-1`) or forward (`1`): within the play's frames while one is under way. */
  protected step(step: 1 | -1): void {
    this.pause();
    const next = this.stepTo(step);
    if (next !== undefined) {
      this.show(next);
    }
  }

  /** The period one step away from the one shown, if there is one. */
  private stepTo(step: 1 | -1): string | undefined {
    const periods = this.stepPeriods();
    const period = this.period();
    return period !== undefined && periods.includes(period)
      ? stepPeriod(periods, period, step)
      : undefined;
  }

  protected setLoop(loop: boolean): void {
    this.loop.set(loop);
  }

  protected setSpeed(speed: PlaySpeed): void {
    this.speed.set(speed);
    if (this.mode() === 'playing') {
      this.schedule();
    }
  }

  /** Space plays or pauses, ← and → step, while the player has focus; the speed select and loop keep their keys. */
  protected onKey(event: KeyboardEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('.speed, .loop')) {
      return;
    }
    if (event.key === ' ' && this.spacePlays()) {
      event.preventDefault();
      if (event.type === 'keydown' && !event.repeat) {
        this.toggle();
      }
    } else if (
      event.type === 'keydown' &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      event.preventDefault();
      this.step(event.key === 'ArrowLeft' ? -1 : 1);
    }
  }

  private start(prepare: PlayPrepare, range: readonly string[]): void {
    this.stop();
    this.mode.set('loading');
    this.announcement.set(
      $localize`:Said to screen readers when the period player starts loading the years it will play@@time.player.loadingStart:Loading the years to play…`,
    );
    this.loading = prepare(range).subscribe({
      next: (event) => this.onEvent(event),
      error: () => {
        this.progress.set(null);
        this.mode.set('idle');
        this.say(
          $localize`:Under the period player when the years to play could not be loaded@@time.player.failed:The years to play could not be loaded.`,
        );
      },
    });
  }

  private onEvent(event: PlayEvent): void {
    if (event.kind === 'loading') {
      this.progress.set({ loaded: event.loaded, total: event.total });
      return;
    }
    this.progress.set(null);
    if (!event.scale) {
      this.mode.set('idle');
      this.say(
        $localize`:Under the period player when fewer than two periods can be shown in the values chosen@@time.player.nothing:There is only one period to show here, so there is nothing to play.`,
      );
      return;
    }
    this.session.set({ frames: event.frames, scale: event.scale, stoppedAt: event.stoppedAt });
    this.scaleChange.emit(event.scale);
    this.mode.set('playing');
    this.show(event.frames[0]);
    this.schedule();
  }

  private schedule(): void {
    this.clearTimer();
    this.timer = setTimeout(() => this.tick(), PLAY_SPEEDS[this.speed()]);
  }

  private tick(): void {
    const session = this.session();
    if (this.mode() !== 'playing' || !session) {
      return;
    }
    if (this.busy()) {
      // The frame shown is still loading: wait for it before the next.
      this.timer = setTimeout(() => this.tick(), 100);
      return;
    }
    const next = nextFrame(session.frames, this.emitted ?? this.period(), this.loop());
    if (next === null) {
      this.mode.set('paused');
      this.say(session.stoppedAt ? this.capNotice(session) : this.endNotice(session));
      return;
    }
    this.show(next);
    this.schedule();
  }

  /** Shows a period and says it. */
  private show(period: string): void {
    this.emitted = period;
    if (this.announceEachPeriod() || this.mode() !== 'playing') {
      this.announcement.set(formatPeriod(period));
    }
    if (period !== this.period()) {
      this.periodChange.emit(period);
    }
  }

  /** Ends the play: no timer, no loading, and the page's own colour classes again. */
  private stop(): void {
    this.clearTimer();
    this.loading?.unsubscribe();
    this.progress.set(null);
    this.notice.set(null);
    this.mode.set('idle');
    if (this.session()) {
      this.session.set(null);
      this.scaleChange.emit(null);
    }
  }

  private say(text: string): void {
    this.notice.set(text);
    this.announcement.set(text);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private endNotice(session: Session): string {
    const last = formatPeriod(session.frames.at(-1));
    return $localize`:Under the period player when it has played to the latest period; the colours stay fixed until another period is chosen@@time.player.ended:Played to ${last}:period:. Colours stay fixed over the range until you choose a period.`;
  }

  private capNotice(session: Session): string {
    const last = formatPeriod(session.frames.at(-1));
    const files = formatNumber(PLAY_CAP.files);
    const values = formatNumber(PLAY_CAP.values);
    return $localize`:Under the period player when it stops at its loading limit; files and values are the limit's counts@@time.player.capped:Stopped at ${last}:period:: one play loads at most ${files}:files: yearly files (${values}:values: values). Play again to go on from here.`;
  }
}
