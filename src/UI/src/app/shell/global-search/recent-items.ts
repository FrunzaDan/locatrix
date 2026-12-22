/** The kinds of result the search remembers when chosen (pages and a page's tabs are not remembered). */
export const RECENT_KINDS = ['place', 'concept', 'dataset', 'indicator', 'category'] as const;
export type RecentKind = (typeof RECENT_KINDS)[number];

/**
 * A result the reader chose in the search: only its kind and id are remembered (an indicator's id is
 * `<dataset id>/<indicator id>`).
 */
export interface RecentItem {
  readonly kind: RecentKind;
  readonly id: string;
}

/** Whether `kind` is one the search remembers. */
export function isRecentKind(kind: unknown): kind is RecentKind {
  return (RECENT_KINDS as readonly unknown[]).includes(kind);
}

/** The one `localStorage` key of the recent choices (ids only, never what the reader typed). */
export const RECENT_STORAGE_KEY = 'lx-recent';

/** How many recent choices are kept. */
export const RECENT_LIMIT = 8;

/** The list stored in `raw`: anything that is not a list of `{kind, id}` is dropped, never thrown on. */
export function parseRecent(raw: string | null): readonly RecentItem[] {
  if (!raw) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const items: RecentItem[] = [];
  for (const entry of parsed as unknown[]) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const { kind, id } = entry as Record<string, unknown>;
    if (isRecentKind(kind) && typeof id === 'string' && id.length > 0 && id.length <= 200) {
      items.push({ kind, id });
    }
  }
  return dedupe(items).slice(0, RECENT_LIMIT);
}

/** `item` first, an earlier copy of it removed, at most {@link RECENT_LIMIT} kept. */
export function pushRecent(list: readonly RecentItem[], item: RecentItem): readonly RecentItem[] {
  return dedupe([{ kind: item.kind, id: item.id }, ...list]).slice(0, RECENT_LIMIT);
}

function dedupe(items: readonly RecentItem[]): RecentItem[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const key = `${i.kind}:${i.id}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** Reads the stored list (empty when storage is blocked). */
export function loadRecent(storage: Pick<Storage, 'getItem'> | undefined): readonly RecentItem[] {
  try {
    return parseRecent(storage?.getItem(RECENT_STORAGE_KEY) ?? null);
  } catch {
    return [];
  }
}

/** Stores the list; an empty list removes the key. A blocked storage is ignored (the list still works in memory). */
export function saveRecent(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined,
  list: readonly RecentItem[],
): void {
  try {
    if (list.length === 0) {
      storage?.removeItem(RECENT_STORAGE_KEY);
    } else {
      storage?.setItem(RECENT_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // Storage blocked (private mode, policy).
  }
}
