/** Whether a band of places by population holds places of a similar size: its last band runs from a town to the capital. */
export function closeInSize({ from, to }: { readonly from: number; readonly to: number }): boolean {
  return to <= 2 * from;
}
