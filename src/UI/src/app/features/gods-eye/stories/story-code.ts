import type { GodsEyeQuery } from '../gods-eye-link.service';

/**
 * A story (ADR-0112): several God's Eye views with the author's captions, carried whole by one link's fragment
 * (`#story=<code>&step=<n>`). No server keeps it, so everything here is untrusted text: `decodeStory` keeps only what
 * the page's own link could hold, and says what it left out.
 */

/** The most views of a story. */
export const STORY_VIEWS_MAX = 12;
/** The longest caption, in characters. */
export const STORY_CAPTION_MAX = 240;
/** The longest link: longer ones are cut by some mail and chat programs. */
export const STORY_LINK_MAX = 8000;
/** The longest value of one parameter of a view (an area of 50 corners has about 1,000 characters). */
const PARAM_MAX = 2000;
/** The most bytes a code may unpack to: a small code can hold a huge text. */
const UNPACKED_MAX = 100_000;
const VERSION = 1;

/** The query parameters of one view, as God's Eye's own link writes them (`map-url-state.ts`). */
export type StoryQuery = Readonly<Record<string, string>>;

export interface StoryView {
  readonly query: StoryQuery;
  /** The author's words, plain text; '' without any. */
  readonly caption: string;
}

/** What could not be taken from a story's code. */
export type StoryProblem =
  /** Not a story, or cut short on its way. */
  | { readonly kind: 'unreadable' }
  /** Packed in a way this browser cannot unpack. */
  | { readonly kind: 'unsupported' }
  /** Views left out: not a view, or beyond {@link STORY_VIEWS_MAX}. */
  | { readonly kind: 'views'; readonly count: number }
  /** Parameters God's Eye does not have. */
  | { readonly kind: 'params'; readonly names: readonly string[] };

export interface DecodedStory {
  /** The views, at least one; empty when nothing could be read. */
  readonly views: readonly StoryView[];
  readonly problems: readonly StoryProblem[];
}

/**
 * Which of the page's parameters a view keeps. Not a curated scene (a story must never look like one), the table (it
 * hides the banner) or the reader's own watch list. A new parameter of the page must be decided here.
 */
const KEPT: Readonly<Record<keyof GodsEyeQuery, boolean>> = {
  layer: true,
  period: true,
  place: true,
  basemap: true,
  borders: true,
  opacity: true,
  view: true,
  overlays: true,
  ohide: true,
  compare: true,
  feature: true,
  measures: true,
  otime: true,
  table: false,
  values: true,
  from: true,
  pop: true,
  scene: false,
  live: true,
  lwin: true,
  trains: true,
  tdate: true,
  ttime: true,
  transit: true,
  reach: true,
  way: true,
  tfrom: true,
  tto: true,
  tby: true,
  stop: true,
  area: true,
  pins: false,
};

const isParam = (key: string): key is keyof GodsEyeQuery => Object.hasOwn(KEPT, key);

/** The parts of a link's query a story's view keeps. */
export function storyQuery(params: Readonly<Record<string, unknown>>): StoryQuery {
  return Object.fromEntries(
    Object.entries(params).filter(
      (e): e is [string, string] =>
        isParam(e[0]) && KEPT[e[0]] && typeof e[1] === 'string' && e[1].length <= PARAM_MAX,
    ),
  );
}

/** A caption as shown: one line of plain text, without control characters or marks that turn the reading direction. */
export function cleanCaption(text: string): string {
  return text
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(0, STORY_CAPTION_MAX);
}

// ── The fragment ──

/** `story=<code>&step=<n>`, n from 1. */
export function storyFragment(code: string, step: number): string {
  return `story=${code}&step=${step}`;
}

/** The code and the step a fragment names (step 1 when it names none); null when it names no story. */
export function parseStoryFragment(
  fragment: string | null | undefined,
): { readonly code: string; readonly step: number } | null {
  const params = new URLSearchParams(fragment ?? '');
  const code = params.get('story');
  const step = Number(params.get('step'));
  return code ? { code, step: Number.isInteger(step) && step > 0 ? step : 1 } : null;
}

// ── The code: '1' + packed or '0' + plain, each base64url of `[version, [[query, caption], …]]` ──

const PLAIN = '0';
const PACKED = '1';

export async function encodeStory(views: readonly StoryView[]): Promise<string> {
  const json = JSON.stringify([
    VERSION,
    views.map((v) => [storyQuery(v.query), cleanCaption(v.caption)]),
  ]);
  const bytes = new TextEncoder().encode(json);
  const plain = PLAIN + toBase64Url(bytes);
  try {
    const packed = await through(bytes, new CompressionStream('deflate-raw'), Infinity);
    const code = PACKED + toBase64Url(packed);
    return code.length < plain.length ? code : plain;
  } catch {
    // A browser without it: the link is longer.
    return plain;
  }
}

export async function decodeStory(code: string): Promise<DecodedStory> {
  const failed = (kind: 'unreadable' | 'unsupported'): DecodedStory => ({
    views: [],
    problems: [{ kind }],
  });
  if (code.length > STORY_LINK_MAX || !/^[01][\w-]+$/.test(code)) {
    return failed('unreadable');
  }
  let unpack: DecompressionStream | null = null;
  if (code[0] === PACKED) {
    try {
      unpack = new DecompressionStream('deflate-raw');
    } catch {
      return failed('unsupported');
    }
  }
  try {
    const raw = fromBase64Url(code.slice(1));
    const bytes = unpack ? await through(raw, unpack, UNPACKED_MAX) : raw;
    return readStory(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  } catch {
    return failed('unreadable');
  }
}

/** The views of an unpacked story, each checked; what is left out is a problem, never an error. */
function readStory(data: unknown): DecodedStory {
  if (!Array.isArray(data) || data[0] !== VERSION || !Array.isArray(data[1])) {
    return { views: [], problems: [{ kind: 'unreadable' }] };
  }
  const listed = data[1] as readonly unknown[];
  const unknown = new Set<string>();
  const views = listed.slice(0, STORY_VIEWS_MAX).flatMap((item): StoryView[] => {
    const [query, caption] = Array.isArray(item) ? (item as readonly unknown[]) : [];
    if (!query || typeof query !== 'object' || Array.isArray(query)) {
      return [];
    }
    const params = query as Readonly<Record<string, unknown>>;
    const kept = storyQuery(params);
    for (const key of Object.keys(params).filter((k) => !Object.hasOwn(kept, k))) {
      unknown.add(cleanCaption(key).slice(0, 40));
    }
    return [{ query: kept, caption: typeof caption === 'string' ? cleanCaption(caption) : '' }];
  });
  if (views.length === 0) {
    return { views, problems: [{ kind: 'unreadable' }] };
  }
  const left = listed.length - views.length;
  return {
    views,
    problems: [
      ...(left > 0 ? [{ kind: 'views', count: left } as const] : []),
      ...(unknown.size > 0 ? [{ kind: 'params', names: [...unknown].slice(0, 5) } as const] : []),
    ],
  };
}

/** The bytes a (de)compression stream makes of `bytes`; throws once they are more than `max`. */
async function through(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
  max: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const writer = stream.writable.getWriter();
  // A failure shows again on the reading side, where it is caught.
  void writer.write(bytes).catch(() => undefined);
  void writer.close().catch(() => undefined);
  const reader = stream.readable.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length;
    if (size > max) {
      void reader.cancel().catch(() => undefined);
      throw new Error('The story unpacks to too much text.');
    }
    chunks.push(next.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}
