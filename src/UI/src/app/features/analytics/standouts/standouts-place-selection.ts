import { computed, linkedSignal, Signal } from '@angular/core';

/**
 * The Stand-outs tab's selected place (`soplace`; from a table button, a map click or the link). The link's id is kept
 * only while it is a place of the level: another level's id is ignored, with no notice. The same id again clears it.
 */
export function placeSelection(
  link: Signal<string | undefined>,
  placeIds: Signal<ReadonlySet<string>>,
) {
  const chosen = linkedSignal<string | null>(() => link() ?? null);
  const selected = computed(() => {
    const id = chosen();
    return id && placeIds().has(id) ? id : null;
  });
  return {
    selected,
    select: (id: string | null): void => chosen.set(id),
    toggle: (id: string): void => chosen.set(selected() === id ? null : id),
  };
}
