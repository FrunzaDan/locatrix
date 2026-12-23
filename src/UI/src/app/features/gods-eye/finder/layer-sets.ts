import type { IconName } from '../../../core/config/icons.constants';

/**
 * Ready-made sets of layers (ADR-0117): switching one on and off, the reader's other layers left as they are. Pure; a
 * set's layers are keys (`FinderLayer.key`).
 */
export interface LayerSet {
  readonly id: string;
  readonly label: string;
  readonly about: string;
  readonly icon: IconName;
  readonly keys: readonly string[];
}

/** Set id → the layers it switched on itself, the only ones it switches off again. */
export type SetRecords = Readonly<Record<string, readonly string[]>>;

export interface LayerSetContent {
  readonly id: string;
  readonly label: string | null;
  readonly icon?: IconName | string;
  readonly layers?: readonly string[];
  readonly scheduled?: readonly string[];
  readonly live?: readonly string[];
  readonly text: (key: string) => string;
}

export const LIVE_KEY = 'live:';
export const SCHEDULED_KEY = 'scheduled:';

/** The sets whose every layer can be switched here; the others are left out. */
export function layerSets(
  figures: readonly LayerSetContent[],
  available: ReadonlySet<string>,
  icon: (name: string | undefined) => IconName,
): LayerSet[] {
  return figures.flatMap((f) => {
    const keys = [
      ...(f.layers ?? []),
      ...(f.scheduled ?? []).map((name) => SCHEDULED_KEY + name),
      ...(f.live ?? []).map((id) => LIVE_KEY + id),
    ];
    return f.label && keys.length > 0 && keys.every((k) => available.has(k))
      ? [{ id: f.id, label: f.label, about: f.text('about'), icon: icon(f.icon), keys }]
      : [];
  });
}

/**
 * `on`: the set switched its layers on and they are all still on. `already`: all on, none of it by the set, so it has
 * nothing to switch off. `off`: something of it is off.
 */
export type SetState = 'on' | 'already' | 'off';

export function setState(set: LayerSet, on: ReadonlySet<string>, records: SetRecords): SetState {
  if (!set.keys.every((k) => on.has(k))) {
    return 'off';
  }
  return (records[set.id]?.length ?? 0) > 0 ? 'on' : 'already';
}

export interface SetPress {
  /** The layers to switch, all to `to`. */
  readonly keys: readonly string[];
  readonly to: boolean;
  readonly records: SetRecords;
}

/**
 * Pressing a set: off → its missing layers on; on → the ones it switched on off again, except those another set that is
 * on also holds (that set switches them off later); already → nothing.
 */
export function pressSet(
  sets: readonly LayerSet[],
  set: LayerSet,
  on: ReadonlySet<string>,
  records: SetRecords,
): SetPress {
  const own = (records[set.id] ?? []).filter((k) => on.has(k));
  const state = setState(set, on, records);
  if (state === 'off') {
    const missing = set.keys.filter((k) => !on.has(k));
    return { keys: missing, to: true, records: { ...records, [set.id]: [...own, ...missing] } };
  }
  if (state === 'already') {
    return { keys: [], to: false, records };
  }
  const next: Record<string, readonly string[]> = { ...records };
  delete next[set.id];
  const others = sets.filter((s) => s.id !== set.id && setState(s, on, records) === 'on');
  const off = own.filter((key) => {
    const heir = others.find((s) => s.keys.includes(key));
    if (heir) {
      next[heir.id] = [...new Set([...(next[heir.id] ?? []), key])];
    }
    return !heir;
  });
  return { keys: off, to: false, records: next };
}

/** A layer the reader switches by hand is theirs: no set switches it off later. */
export function withoutKey(records: SetRecords, key: string): SetRecords {
  return Object.fromEntries(
    Object.entries(records).map(([id, keys]) => [id, keys.filter((k) => k !== key)]),
  );
}
