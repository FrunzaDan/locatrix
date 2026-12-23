/** The layers the reader switched on by hand lately (ADR-0117), kept in this browser. Pure; a layer is its key. */

export const RECENT_LAYERS_KEY = 'locatrix.recentLayers';

/** More than are shown: those now on are not listed. */
export const RECENT_LAYERS_KEPT = 12;
export const RECENT_LAYERS_SHOWN = 5;

/** The stored list; anything that is not a list of keys is dropped, never thrown on. */
export function parseRecentLayers(raw: string | null): readonly string[] {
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
  const keys = (parsed as unknown[]).filter(
    (k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 200,
  );
  return [...new Set(keys)].slice(0, RECENT_LAYERS_KEPT);
}

export function pushRecentLayer(list: readonly string[], key: string): readonly string[] {
  return [key, ...list.filter((k) => k !== key)].slice(0, RECENT_LAYERS_KEPT);
}

/** Those listed: known here (an id the catalog no longer has is skipped) and not on now. */
export function shownRecentLayers<L extends { readonly key: string; readonly on: boolean }>(
  list: readonly string[],
  layers: readonly L[],
): L[] {
  const byKey = new Map(layers.map((l) => [l.key, l]));
  return list
    .flatMap((key) => {
      const layer = byKey.get(key);
      return layer && !layer.on ? [layer] : [];
    })
    .slice(0, RECENT_LAYERS_SHOWN);
}

export function loadRecentLayers(storage: Pick<Storage, 'getItem'> | undefined): readonly string[] {
  try {
    return parseRecentLayers(storage?.getItem(RECENT_LAYERS_KEY) ?? null);
  } catch {
    return [];
  }
}

/** An empty list removes the key; a blocked storage is ignored (the list still works in memory). */
export function saveRecentLayers(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined,
  list: readonly string[],
): void {
  try {
    if (list.length === 0) {
      storage?.removeItem(RECENT_LAYERS_KEY);
    } else {
      storage?.setItem(RECENT_LAYERS_KEY, JSON.stringify(list));
    }
  } catch {
    // Storage blocked (private mode, policy).
  }
}
