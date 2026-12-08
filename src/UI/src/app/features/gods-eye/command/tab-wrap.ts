/**
 * Tab inside a modal box: from the last focusable element forward to the first, from the first back to the last, and
 * from anywhere outside the box to its first (or last, going back). Null: let the browser move focus as usual.
 */
export function tabTarget<T>(focusable: readonly T[], active: unknown, back: boolean): T | null {
  if (focusable.length === 0) {
    return null;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const index = focusable.indexOf(active as T);
  if (index < 0) {
    return back ? last : first;
  }
  if (back && index === 0) {
    return last;
  }
  if (!back && index === focusable.length - 1) {
    return first;
  }
  return null;
}
