import { TestBed } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import { PLAY_SPEEDS, PlayScale } from '../../analytics/period-range';
import { PlayEvent } from './period-play';
import { PeriodPlayerComponent } from './period-player.component';

/** Latest first, as the period select lists them. */
const PERIODS = ['2024', '2023', '2022', '2021'];
const NORMAL = PLAY_SPEEDS.normal;

function scale(from: string, to: string): PlayScale {
  return {
    values: [1, 2, 3],
    reference: { value: 2, label: `Testland in ${to}` },
    from,
    to,
    label: `colours fixed over ${from}–${to}`,
  };
}

describe('PeriodPlayerComponent', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** The player with a page around it: `periodChange` is written back into `period`, as the pages do. */
  function render(
    options: {
      periods?: readonly string[];
      period?: string;
      disabledReason?: string | null;
      prepared?: (range: readonly string[]) => Observable<PlayEvent>;
    } = {},
  ) {
    const ranges: (readonly string[])[] = [];
    const events = new Subject<PlayEvent>();
    const fixture = TestBed.createComponent(PeriodPlayerComponent);
    const shown: string[] = [];
    const scales: (PlayScale | null)[] = [];
    fixture.componentRef.setInput('periods', options.periods ?? PERIODS);
    fixture.componentRef.setInput('period', options.period ?? '2024');
    fixture.componentRef.setInput('disabledReason', options.disabledReason ?? null);
    fixture.componentRef.setInput(
      'prepare',
      options.prepared ??
        ((range: readonly string[]) => {
          ranges.push(range);
          return events.asObservable();
        }),
    );
    fixture.componentInstance.periodChange.subscribe((p) => {
      shown.push(p);
      fixture.componentRef.setInput('period', p);
    });
    fixture.componentInstance.scaleChange.subscribe((s) => scales.push(s));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const button = (cls: string) => root.querySelector<HTMLButtonElement>(`button.${cls}`);
    return {
      fixture,
      root,
      ranges,
      events,
      shown,
      scales,
      button,
      click: (cls: string) => {
        button(cls)!.click();
        fixture.detectChanges();
      },
      key: (key: string, target: Element = button('back')!) => {
        for (const type of ['keydown', 'keyup']) {
          target.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
        }
        fixture.detectChanges();
      },
      status: () => root.querySelector('.status')!.textContent!.trim(),
      said: () => root.querySelector('.announcement')!.textContent!.trim(),
      tick: (ms: number) => {
        vi.advanceTimersByTime(ms);
        fixture.detectChanges();
      },
      ready: (frames: string[], stoppedAt: string | null = null) => {
        events.next({
          kind: 'ready',
          frames,
          scale: scale(frames[0], frames[frames.length - 1]),
          stoppedAt,
        });
        fixture.detectChanges();
      },
    };
  }

  it('shows nothing with fewer than two periods', () => {
    const { root } = render({ periods: ['2024'] });
    expect(root.querySelector('button')).toBeNull();
  });

  it('names its buttons and its keys for screen readers', () => {
    const { root, button } = render();
    expect(root.querySelector('[role="group"]')!.getAttribute('aria-label')).toBe(
      'Play through time',
    );
    expect(button('back')!.getAttribute('aria-label')).toBe('Previous period');
    expect(button('play')!.getAttribute('aria-label')).toBe('Play through the periods');
    expect(button('forward')!.getAttribute('aria-label')).toBe('Next period');
    expect(button('loop')!.getAttribute('aria-pressed')).toBe('false');
    const keys = root.querySelector('[role="group"]')!.getAttribute('aria-describedby')!;
    expect(root.querySelector(`#${keys}`)!.textContent).toContain('Space plays or pauses');
  });

  it('steps through every period, says the one shown and stops at either end', () => {
    const view = render({ period: '2022' });
    view.click('forward');
    expect(view.shown).toEqual(['2023']);
    expect(view.said()).toBe('2023');
    view.click('forward');
    expect(view.button('forward')!.getAttribute('aria-disabled')).toBe('true');
    view.click('back');
    view.click('back');
    view.click('back');
    view.click('back');
    expect(view.shown).toEqual(['2023', '2024', '2023', '2022', '2021']);
    expect(view.button('back')!.getAttribute('aria-disabled')).toBe('true');
    expect(view.scales).toEqual([]); // a still map keeps its own colours
  });

  it('draws how far the loading and the play have come in a bar, hidden from screen readers', () => {
    vi.useFakeTimers();
    const view = render({ period: '2022' });
    const fill = () => view.root.querySelector<HTMLElement>('.progress .fill')?.style.transform;
    expect(view.root.querySelector('.progress')).toBeNull();
    view.click('play');
    view.events.next({ kind: 'loading', loaded: 1, total: 4 });
    view.fixture.detectChanges();
    expect(view.root.querySelector('.progress')!.getAttribute('aria-hidden')).toBe('true');
    expect(fill()).toBe('scaleX(0.25)');
    view.ready(['2022', '2023', '2024']);
    expect(fill()).toBe('scaleX(0.333333)');
    view.tick(NORMAL);
    expect(fill()).toBe('scaleX(0.666667)');
    // A period chosen outside the player ends the play, and the bar goes.
    view.fixture.componentRef.setInput('period', '2021');
    view.fixture.detectChanges();
    expect(view.root.querySelector('.progress')).toBeNull();
  });

  it('marks where the period shown sits on a still track, hidden from screen readers', () => {
    const view = render({ period: '2022' });
    const timeline = () => view.root.querySelector<HTMLElement>('.timeline');
    expect(timeline()!.getAttribute('aria-hidden')).toBe('true');
    const at = () => timeline()!.querySelector<HTMLElement>('.at')!.style.left;
    const before = at();
    view.click('forward');
    expect(at()).not.toBe(before);
    view.fixture.componentRef.setInput('period', '2099');
    view.fixture.detectChanges();
    expect(timeline()).toBeNull();
  });

  it('loads the range before playing it, with a progress, then plays oldest to newest on one scale', () => {
    vi.useFakeTimers();
    const view = render({ period: '2022' });
    view.click('play');
    expect(view.ranges).toEqual([['2022', '2023', '2024']]);
    expect(view.button('play')!.getAttribute('aria-label')).toBe('Pause');
    expect(view.said()).toBe('Loading the years to play…');
    view.events.next({ kind: 'loading', loaded: 1, total: 3 });
    view.fixture.detectChanges();
    expect(view.status()).toBe('Loading the years to play: 1 of 3…');
    expect(view.shown).toEqual([]); // nothing is shown before it is loaded

    view.ready(['2022', '2023', '2024']);
    expect(view.scales).toEqual([scale('2022', '2024')]);
    expect(view.status()).toBe('Colours fixed over 2022–2024');
    view.tick(NORMAL);
    expect(view.shown).toEqual(['2023']);
    expect(view.said()).toBe('2023');
    view.tick(NORMAL);
    view.tick(NORMAL);
    expect(view.shown).toEqual(['2023', '2024']);
    // At the end it stays on the last period, its colours still fixed.
    expect(view.status()).toBe(
      'Played to 2024. Colours stay fixed over the range until you choose a period.',
    );
    expect(view.scales).toEqual([scale('2022', '2024')]);
    expect(view.button('play')!.getAttribute('aria-label')).toBe('Play through the periods');
  });

  it('says only the start and the period paused at when each period is not to be said (God’s Eye)', () => {
    vi.useFakeTimers();
    const view = render({ period: '2022' });
    view.fixture.componentRef.setInput('announceEachPeriod', false);
    view.click('play');
    expect(view.said()).toBe('Loading the years to play…');
    view.ready(['2022', '2023', '2024']);
    view.tick(NORMAL);
    expect(view.shown).toEqual(['2023']);
    expect(view.said()).toBe('Loading the years to play…'); // no frame said while it plays
    view.click('play'); // pause
    expect(view.said()).toBe('2023');
    view.click('forward'); // a step is always said
    expect(view.said()).toBe('2024');
  });

  it('plays from the oldest period when the latest is shown, and loops when asked', () => {
    vi.useFakeTimers();
    const view = render({ period: '2024' });
    view.click('loop');
    expect(view.button('loop')!.getAttribute('aria-pressed')).toBe('true');
    view.click('play');
    expect(view.ranges).toEqual([['2021', '2022', '2023', '2024']]);
    view.ready(['2023', '2024']);
    expect(view.shown).toEqual(['2023']);
    view.tick(NORMAL);
    view.tick(NORMAL);
    view.tick(NORMAL);
    expect(view.shown).toEqual(['2023', '2024', '2023', '2024']);
  });

  it('waits for the page while the period shown is loading', () => {
    vi.useFakeTimers();
    const view = render({ period: '2022' });
    view.click('play');
    view.ready(['2022', '2023', '2024']);
    view.fixture.componentRef.setInput('busy', true);
    view.tick(NORMAL * 3);
    expect(view.shown).toEqual([]);
    view.fixture.componentRef.setInput('busy', false);
    view.tick(100);
    expect(view.shown).toEqual(['2023']);
  });

  it('ends the play and its fixed scale when the period is chosen elsewhere', () => {
    vi.useFakeTimers();
    const view = render({ period: '2022' });
    view.click('play');
    view.ready(['2022', '2023', '2024']);
    view.fixture.componentRef.setInput('period', '2021');
    view.fixture.detectChanges();
    expect(view.scales).toEqual([scale('2022', '2024'), null]);
    view.tick(NORMAL * 2);
    expect(view.shown).toEqual([]);
    expect(view.status()).toBe('');
  });

  it('ends the play when the indicator or the view changes (a new loader)', () => {
    const view = render({ period: '2022' });
    view.click('play');
    view.ready(['2022', '2023', '2024']);
    view.fixture.componentRef.setInput('prepare', () => new Subject<PlayEvent>());
    view.fixture.detectChanges();
    expect(view.scales).toEqual([scale('2022', '2024'), null]);
  });

  it('pauses with the scale kept, and steps within the range played', () => {
    vi.useFakeTimers();
    const view = render({ period: '2022' });
    view.click('play');
    view.ready(['2022', '2023', '2024']);
    view.click('play'); // pause
    view.tick(NORMAL * 2);
    expect(view.shown).toEqual([]);
    view.click('forward');
    expect(view.shown).toEqual(['2023']);
    view.click('back');
    expect(view.button('back')!.getAttribute('aria-disabled')).toBe('true'); // 2021 is not in the range played
    expect(view.scales).toEqual([scale('2022', '2024')]);
  });

  it('says when a play runs, from its loading to a pause, an end or a stop', () => {
    vi.useFakeTimers();
    const view = render({ period: '2022' });
    const playing: boolean[] = [];
    view.fixture.componentInstance.playingChange.subscribe((p) => playing.push(p));
    view.click('play');
    expect(playing).toEqual([true]); // loading the years already counts
    view.ready(['2022', '2023', '2024']);
    view.click('play'); // pause
    view.click('play'); // on again
    view.tick(NORMAL * 3); // played to the end
    expect(playing).toEqual([true, false, true, false]);
    view.click('play');
    view.fixture.componentRef.setInput('period', '2021'); // chosen elsewhere: stopped
    view.fixture.detectChanges();
    expect(playing).toEqual([true, false, true, false, true, false]);
  });

  it('stops at the cap with a notice, and goes on from there with a new range', () => {
    vi.useFakeTimers();
    const view = render({ period: '2021' });
    view.click('play');
    view.ready(['2021', '2022'], '2023');
    view.tick(NORMAL);
    view.tick(NORMAL);
    expect(view.shown).toEqual(['2022']);
    expect(view.status()).toBe(
      'Stopped at 2022: one play loads at most 12 yearly files (750,000 values). Play again to go on from here.',
    );
    expect(view.said()).toBe(view.status());
    view.click('play');
    expect(view.ranges).toEqual([
      ['2021', '2022', '2023', '2024'],
      ['2022', '2023', '2024'],
    ]);
  });

  it('says when there is nothing to play, and when the years could not be loaded', () => {
    const view = render({ period: '2022' });
    view.click('play');
    view.events.next({ kind: 'ready', frames: ['2022'], scale: null, stoppedAt: null });
    view.fixture.detectChanges();
    expect(view.status()).toBe(
      'There is only one period to show here, so there is nothing to play.',
    );
    view.click('play');
    view.events.error(new Error('offline'));
    view.fixture.detectChanges();
    expect(view.status()).toBe('The years to play could not be loaded.');
    expect(view.scales).toEqual([]);
  });

  it('plays or pauses with Space and steps with the arrow keys, leaving the speed and loop their keys', () => {
    const view = render({ period: '2022' });
    view.key('ArrowRight');
    expect(view.shown).toEqual(['2023']);
    view.key('ArrowLeft');
    expect(view.shown).toEqual(['2023', '2022']);
    view.key(' ');
    expect(view.ranges.length).toBe(1);
    expect(view.button('play')!.getAttribute('aria-label')).toBe('Pause');
    view.key(' ');
    expect(view.button('play')!.getAttribute('aria-label')).toBe('Play through the periods');
    view.key('ArrowRight', view.button('loop')!);
    expect(view.shown).toEqual(['2023', '2022']);
  });

  it('keeps focus and its keys on a step button that reached the last period', () => {
    const view = render({ period: '2023' });
    document.body.append(view.root);
    const forward = view.button('forward')!;
    forward.focus();
    view.click('forward');
    expect(forward.disabled).toBe(false);
    expect(forward.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(forward);
    view.click('forward'); // nothing after the last
    view.key('ArrowLeft', forward);
    expect(view.shown).toEqual(['2024', '2023']);
  });

  it('leaves Space to the focused button where it cannot play, and says only the arrow keys', () => {
    const view = render({ disabledReason: 'Two indicators cannot be played.' });
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    view.button('back')!.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(false);
    const keys = view.root.querySelector('[role="group"]')!.getAttribute('aria-describedby')!;
    expect(view.root.querySelector(`#${keys}`)!.textContent!.trim()).toBe(
      'The left and right arrow keys step one period.',
    );
  });

  it('turns play off with its reason and keeps the steps', () => {
    const view = render({ disabledReason: 'Two indicators cannot be played.' });
    expect(view.button('play')!.disabled).toBe(true);
    expect(view.status()).toBe('Two indicators cannot be played.');
    expect(view.button('back')!.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('never plays by itself under reduced motion: steps only', () => {
    const query = {
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    vi.stubGlobal('matchMedia', () => query);
    const view = render({ period: '2022' });
    expect(view.button('play')).toBeNull();
    expect(view.button('loop')).toBeNull();
    expect(view.status()).toBe('Reduced motion: step through the periods.');
    view.key(' ');
    expect(view.ranges).toEqual([]);
    view.click('forward');
    expect(view.shown).toEqual(['2023']);
  });

  it('pauses a play when the browser tab is hidden or the page says it is out of sight', () => {
    vi.useFakeTimers();
    const view = render({ period: '2022' });
    view.click('play');
    view.ready(['2022', '2023', '2024']);
    view.tick(NORMAL);
    expect(view.shown).toEqual(['2023']);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    view.tick(NORMAL * 3);
    expect(view.shown).toEqual(['2023']);
    expect(view.button('play')!.getAttribute('aria-label')).toBe('Play through the periods');
    // Playing again and then the page scrolling out of sight pauses it too.
    vi.restoreAllMocks();
    view.click('play');
    view.tick(NORMAL);
    expect(view.shown).toEqual(['2023', '2024']);
    view.fixture.componentRef.setInput('period', '2022');
    view.click('play');
    view.fixture.componentRef.setInput('suspended', true);
    view.fixture.detectChanges();
    expect(view.button('play')!.getAttribute('aria-label')).toBe('Play through the periods');
  });
});
