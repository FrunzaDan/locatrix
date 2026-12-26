import {
  applicableSections,
  isSection,
  liveWindows,
  openSection,
  speedChoice,
  TimelineSection,
} from './timeline';

describe('timeline sections', () => {
  it('lists the sections that apply, in order', () => {
    expect(applicableSections({ periods: true, clock: true, live: true })).toEqual([
      'period',
      'clock',
      'live',
    ]);
    expect(applicableSections({ periods: false, clock: true, live: false })).toEqual(['clock']);
    expect(applicableSections({ periods: false, clock: false, live: false })).toEqual([]);
  });

  it('opens the remembered section on the first call, else the most specific', () => {
    expect(openSection(['period', 'clock'], null, 'period')).toBe('period');
    expect(openSection(['period', 'clock'], null, 'live')).toBe('clock');
    expect(openSection(['period', 'live'], null, null)).toBe('live');
    expect(openSection(['period'], null, null)).toBe('period');
  });

  it('opens a section that has just appeared, the preferred one when several appear', () => {
    expect(openSection(['period', 'clock'], ['period'], 'period')).toBe('clock');
    expect(openSection(['period', 'clock', 'live'], ['period'], 'period')).toBe('live');
    expect(openSection(['period', 'clock', 'live'], ['period'], 'clock')).toBe('clock');
  });

  it('does not let the fill period alone replace a clock or live section open or remembered', () => {
    // A link with a live layer: the live window is remembered (or appeared first); the indicator's period loads after.
    expect(openSection(['period'], [], 'live')).toBe('live');
    expect(openSection(['period', 'live'], ['live'], 'live')).toBe('live');
    expect(openSection(['period', 'clock'], ['clock'], 'clock')).toBe('clock');
    // Nothing more specific open or remembered: the period opens.
    expect(openSection(['period'], [], null)).toBe('period');
    // A clock or live layer switched on still opens over the period.
    expect(openSection(['period', 'live'], ['period'], 'period')).toBe('live');
  });

  it('keeps the open section while it applies, else falls back to the most specific', () => {
    expect(openSection(['period', 'clock'], ['period', 'clock'], 'period')).toBe('period');
    expect(openSection(['period'], ['period', 'clock'], 'clock')).toBe('period');
    expect(openSection(['period', 'clock'], ['period', 'clock', 'live'], 'live')).toBe('clock');
  });

  it('keeps the preference while nothing applies', () => {
    const none: TimelineSection[] = [];
    expect(openSection(none, ['clock'], 'clock')).toBe('clock');
    expect(openSection(none, null, null)).toBeNull();
  });

  it('reads only section names from storage', () => {
    expect(['period', 'clock', 'live', 'other', null].map(isSection)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });
});

describe('timeline live windows and clock speeds', () => {
  it('offers every window of the layers on, in the order first listed', () => {
    expect(
      liveWindows([{ windows: ['day', 'week'] }, { windows: ['hour', 'day'] }, { windows: null }]),
    ).toEqual(['day', 'week', 'hour']);
    expect(liveWindows([{}])).toEqual([]);
  });

  it('keeps a known speed and starts at the first otherwise', () => {
    expect(speedChoice(300)).toBe(300);
    expect(speedChoice(900)).toBe(900);
    expect(speedChoice(0)).toBe(60);
    expect(speedChoice(7)).toBe(60);
  });
});
