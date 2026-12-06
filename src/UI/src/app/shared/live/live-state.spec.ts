import { isDue, livePause, liveState } from './live-state';

const T = 1_800_000_000_000;
const MIN = 60_000;

describe('live-state', () => {
  it('is loading before any answer and failed when the first attempt failed', () => {
    expect(liveState({ lastAttempt: null, lastSuccess: null, lastFailed: false }, T, 60)).toBe(
      'loading',
    );
    expect(liveState({ lastAttempt: T, lastSuccess: null, lastFailed: false }, T, 60)).toBe(
      'loading',
    );
    expect(liveState({ lastAttempt: T, lastSuccess: null, lastFailed: true }, T, 60)).toBe(
      'failed',
    );
  });

  it('is live up to 3 refresh periods after the last answer, then stale, then failed', () => {
    const answered = (ago: number, lastFailed: boolean) =>
      liveState({ lastAttempt: T, lastSuccess: T - ago, lastFailed }, T, 60);
    expect(answered(0, false)).toBe('live');
    expect(answered(3 * MIN, true)).toBe('live');
    expect(answered(3 * MIN + 1, true)).toBe('stale');
    expect(answered(10 * MIN, true)).toBe('stale');
    expect(answered(10 * MIN + 1, true)).toBe('failed');
    // After a long pause the old answer is stale until the next one, not failed.
    expect(answered(60 * MIN, false)).toBe('stale');
  });

  it('is due when never asked or asked a full refresh period ago, never sooner', () => {
    expect(isDue(null, T, 60)).toBe(true);
    expect(isDue(T - 59_999, T, 60)).toBe(false);
    expect(isDue(T - 60_000, T, 60)).toBe(true);
    expect(isDue(T - 500, T, 0)).toBe(false);
  });

  it('pauses for save-data first, then history, a hidden tab, and idleness', () => {
    const none = {
      saveData: false,
      saveDataStarted: false,
      history: false,
      hidden: false,
      idle: false,
    };
    expect(livePause(none)).toBeNull();
    expect(livePause({ ...none, saveData: true })).toBe('saveData');
    expect(livePause({ ...none, saveData: true, saveDataStarted: true })).toBeNull();
    expect(livePause({ ...none, history: true, hidden: true, idle: true })).toBe('history');
    expect(livePause({ ...none, hidden: true, idle: true })).toBe('hidden');
    expect(livePause({ ...none, idle: true })).toBe('idle');
  });
});
