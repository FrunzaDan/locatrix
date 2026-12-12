import { fold } from '../../core/i18n/text';

/** A run of text, marked when it matches a search word. */
export interface HighlightSegment {
  readonly text: string;
  readonly match: boolean;
}

/**
 * Splits `text` into runs so the words the user searched for can be marked (`<mark>`). Matching ignores case and
 * diacritics (`fold()`: "somaj" and "şomaj" find "Șomajul") and is literal (no pattern characters). The text is
 * folded one character at a time, so each match maps back to the original characters it came from. With no terms,
 * or no match, the text is one unmarked run.
 */
export function highlightSegments(text: string, terms: readonly string[]): HighlightSegment[] {
  const wanted = terms.map(fold).filter((t) => t.length > 0);
  if (text === '' || wanted.length === 0) {
    return [{ text, match: false }];
  }
  const { folded, starts, ends } = foldWithOrigins(text);
  // Ranges of every match in the original text, merged where they touch or overlap.
  const ranges: [number, number][] = [];
  for (const term of wanted) {
    let from = folded.indexOf(term);
    while (from !== -1) {
      ranges.push([starts[from], ends[from + term.length - 1]]);
      from = folded.indexOf(term, from + term.length);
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

/**
 * `fold(text)` with, for each folded code unit, the range of the original character it came from. A character that
 * folds to nothing (a lone combining mark) joins the character before it, so a mark is never cut from its letter.
 */
function foldWithOrigins(text: string): { folded: string; starts: number[]; ends: number[] } {
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let at = 0;
  for (const char of text) {
    const part = fold(char);
    if (part === '' && ends.length > 0) {
      ends[ends.length - 1] = at + char.length;
    }
    // One origin per UTF-16 unit of the folded part, as `folded` is indexed.
    for (let k = part.length; k > 0; k--) {
      starts.push(at);
      ends.push(at + char.length);
    }
    folded += part;
    at += char.length;
  }
  return { folded, starts, ends };
}
