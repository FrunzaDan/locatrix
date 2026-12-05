/** A place or dataset the reader chose in the search: only its kind and id are remembered. */
export interface RecentItem {
  readonly kind: 'place' | 'dataset';
  readonly id: string;
}

/** The one `localStorage` key of the recent choices (ids only, never what the reader typed). */
export const RECENT_STORAGE_KEY = 'lx-recent';

/** How many recent choices are kept. */
export const RECENT_LIMIT = 6;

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
    if ((kind === 'place' || kind === 'dataset') && typeof id === 'string' && id.length > 0) {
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
