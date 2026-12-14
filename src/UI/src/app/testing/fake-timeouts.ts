import { vi } from 'vitest';

// Fake timeouts with real animation frames, for page specs that step a delay (a polite announcement) while Angular
// keeps rendering. jsdom (31.1+) runs its frames (requestAnimationFrame, focus fixup) on `setTimeout`, so faking
// `setTimeout` alone would stop every frame too, and with them zoneless change detection, which runs on the first of a
// timeout or a frame: `whenStable()` would never settle. In a browser a frame is not a timeout; here it is again.

/** Fakes `setTimeout` only (step it with `vi.advanceTimersByTime`); frames keep running on the real clock. */
export function fakeTimeoutsOnly(): void {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    Number(realSetTimeout(() => callback(performance.now()), 1000 / 60)),
  );
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => realClearTimeout(handle));
}

/** Undoes `fakeTimeoutsOnly`: real timers and jsdom's own frames again. */
export function realTimers(): void {
  vi.useRealTimers();
  vi.unstubAllGlobals();
}
