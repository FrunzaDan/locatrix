/** A long calculation that may pause at each `yield`, and returns its result at the end. */
export type Steps<T> = Generator<void, T, void>;

/** How long one slice may hold the page (ms): under a frame. */
export const SLICE_MS = 12;

/** Runs a calculation to its end at once (specs, and callers that need the result now). */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) {
      return step.value;
    }
  }
}

/**
 * Runs a calculation in slices of {@link SLICE_MS} on timers, so the page answers between them; `done` gets the result.
 * `atOnce` runs the first slice now, not on a timer: a short calculation is then done before the page is drawn, and its
 * loading state never flashes. Returns what stops it: after that nothing runs and `done` is never called.
 */
export function runInSlices<T>(
  steps: Steps<T>,
  done: (result: T) => void,
  atOnce = false,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const slice = () => {
    timer = null;
    const start = performance.now();
    do {
      const step = steps.next();
      if (step.done) {
        done(step.value);
        return;
      }
    } while (performance.now() - start < SLICE_MS);
    timer = setTimeout(slice, 0);
  };
  if (atOnce) {
    slice();
  } else {
    timer = setTimeout(slice, 0);
  }
  return () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
}
