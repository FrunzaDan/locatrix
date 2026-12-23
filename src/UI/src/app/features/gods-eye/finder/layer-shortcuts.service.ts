import { Injectable, signal } from '@angular/core';
import { SetRecords, withoutKey } from './layer-sets';
import { loadRecentLayers, pushRecentLayer, saveRecentLayers } from './recent-layers';

/**
 * What the layer finder remembers (ADR-0117): the layers switched on by hand lately (in this browser) and, while the
 * app runs, what each ready-made set switched on. The switches themselves tell it (`switched`): a link, a scene or a
 * story never does.
 */
@Injectable({ providedIn: 'root' })
export class LayerShortcuts {
  private readonly storage = browserStorage();

  readonly recent = signal<readonly string[]>(loadRecentLayers(this.storage));
  readonly setRecords = signal<SetRecords>({});

  /** The reader turned a layer's switch: the layer is theirs, and one switched on is remembered. */
  switched(key: string, on: boolean): void {
    this.setRecords.update((records) => withoutKey(records, key));
    if (on) {
      this.keep(pushRecentLayer(this.recent(), key));
    }
  }

  clearRecent(): void {
    this.keep([]);
  }

  private keep(list: readonly string[]): void {
    this.recent.set(list);
    saveRecentLayers(this.storage, list);
  }
}

/** Reading `localStorage` itself throws when a browser blocks it. */
function browserStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
