/** A run of text, marked when it matches a search word. */
export interface HighlightSegment {
  readonly text: string;
  readonly match: boolean;
}

/**
 * Splits `text` into runs so the words the user searched for can be marked (`<mark>`). Matching is case-insensitive
 * and literal (no pattern characters); words are the lower-cased terms of the search. With no terms, or no match,
 * the text is one unmarked run.
 */
export function highlightSegments(text: string, terms: readonly string[]): HighlightSegment[] {
  const wanted = terms.filter((t) => t.length > 0);
  if (text === '' || wanted.length === 0) {
    return [{ text, match: false }];
  }
  const lower = text.toLowerCase();
  // Ranges of every match, merged where they touch or overlap.
  const ranges: [number, number][] = [];
  for (const term of wanted) {
    let from = lower.indexOf(term);
    while (from !== -1) {
      ranges.push([from, from + term.length]);
      from = lower.indexOf(term, from + term.length);
    }
  }
  if (ranges.length === 0) {
    return [{ text, match: false }];
  }
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r[0] <= last[1]) {
      last[1] = Math.max(last[1], r[1]);
    } else {
      merged.push([r[0], r[1]]);
    }
  }
  const segments: HighlightSegment[] = [];
  let at = 0;
  for (const [start, end] of merged) {
    if (start > at) {
      segments.push({ text: text.slice(at, start), match: false });
    }
    segments.push({ text: text.slice(start, end), match: true });
    at = end;
  }
  if (at < text.length) {
    segments.push({ text: text.slice(at), match: false });
  }
  return segments;
}
