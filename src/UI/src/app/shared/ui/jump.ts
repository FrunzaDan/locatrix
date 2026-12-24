/** What a reader does to move the page themselves: from then on it is theirs. */
export const READER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/** For how many frames a jump is checked: the step a smooth scroll still adds comes with the first. */
const FRAMES = 4;

/** A jump under way. */
export interface Jump {
  /** Whether a movement of the page may still be a smooth scroll's last step, not the reader's. */
  readonly settling: () => boolean;
  readonly cancel: () => void;
}

/** The jump last made: the page has one scroll position, so a new jump takes over from it. */
let running: Jump | undefined;

/** Ends the check of the last jump. For what starts a smooth scroll of its own, which must not be undone. */
export function endJump(): void {
  running?.cancel();
}

/**
 * Moves the page at once with `go` and sees to it that it lands there. A smooth scroll still running when the page
 * jumps adds its next step after the jump (up to hundreds of px on a slow device; a second jump in the same frame does
 * not help), so the next frames put the page back when it is not where the jump left it. Ends at the reader's first
 * wheel, touch, key or press, at the next jump and with {@link endJump}.
 */
export function jump(
  doc: Document,
  go: () => void,
  at: () => number = () => doc.defaultView?.scrollY ?? 0,
): Jump {
  endJump();
  go();
  const win = doc.defaultView;
  let y = at();
  let frames = win ? FRAMES : 0;
  let frame = 0;
  const cancel = () => {
    frames = 0;
    win?.cancelAnimationFrame(frame);
    READER_MOVES.forEach((type) => doc.removeEventListener(type, cancel, true));
  };
  const check = () => {
    if (Math.abs(at() - y) > 1) {
      go();
      y = at();
    }
    frames--;
    if (frames > 0) {
      frame = win!.requestAnimationFrame(check);
    } else {
      cancel();
    }
  };
  if (win) {
    READER_MOVES.forEach((type) =>
      doc.addEventListener(type, cancel, { capture: true, passive: true }),
    );
    frame = win.requestAnimationFrame(check);
  }
  running = { settling: () => frames > 0, cancel };
  return running;
}
