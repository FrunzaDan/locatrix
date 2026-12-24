import { SCROLL_GAP, TOP_BAR } from '../tab-bar/tab-start';

/** One section of a page: the id its address ends in (`#<id>`), its heading's words, and whether it lies in another. */
export interface PageSection {
  readonly id: string;
  readonly label: string;
  readonly nested: boolean;
}

/**
 * What counts as a section: every `h2` with an id, and any other element with an id that a template marks with
 * `data-page-section`. The attribute's value is the section's name; empty, the element's own words are.
 */
const SECTIONS = 'h2[id], [data-page-section][id]';

/** A heading's words without the badge that counts what is under it ("Datasets 35"). */
function wordsOf(heading: HTMLElement): string {
  const copy = heading.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.count').forEach((badge) => badge.remove());
  return copy.textContent ?? '';
}

/** The sections shown inside `root`, in reading order: read from the page, so none is listed that is not there. */
export function pageSections(root: HTMLElement): PageSection[] {
  return [...root.querySelectorAll<HTMLElement>(SECTIONS)].flatMap((el) => {
    const label = (el.dataset['pageSection'] || wordsOf(el)).replace(/\s+/g, ' ').trim();
    return label && !el.closest('[hidden]')
      ? [{ id: el.id, label, nested: el.tagName !== 'H2' }]
      : [];
  });
}

/** Whether two lists name the same sections, so a page that changes elsewhere does not redraw the list. */
export function sameSections(a: readonly PageSection[], b: readonly PageSection[]): boolean {
  return a.length === b.length && a.every((s, i) => s.id === b[i].id && s.label === b[i].label);
}

/** A few px of room: a section scrolled to stands where the bars end, give or take a rounded pixel. */
const TOLERANCE = 8;

/**
 * The section being read: the last one whose start has reached the bars over the page. At the very end of the page the
 * last ones cannot get there: then the one the address names when it is in view, else the last.
 */
export function currentSection(
  root: HTMLElement,
  sections: readonly PageSection[],
  asked: string | null,
): string | null {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  if (!view || sections.length === 0) {
    return null;
  }
  const top = (id: string) => doc.getElementById(id)?.getBoundingClientRect().top ?? Infinity;
  const atEnd =
    view.scrollY > 0 && view.scrollY + view.innerHeight >= doc.documentElement.scrollHeight - 2;
  if (atEnd) {
    const wanted = sections.find((s) => s.id === asked);
    const at = wanted ? top(wanted.id) : Infinity;
    return at >= 0 && at < view.innerHeight ? wanted!.id : sections.at(-1)!.id;
  }
  const bars =
    parseFloat(view.getComputedStyle(root).getPropertyValue('--lx-scroll-top')) ||
    TOP_BAR + SCROLL_GAP;
  return sections.filter((s) => top(s.id) <= bars + TOLERANCE).at(-1)?.id ?? null;
}
