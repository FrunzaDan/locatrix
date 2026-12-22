import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { GodsEyeLink } from '../gods-eye-link.service';
import { formatPins, PIN_LIMIT, parsePin, parsePins } from './pins';

/** A pinned place (by id) or map feature (by overlay layer and feature id). */
export type PinRef =
  | { readonly kind: 'place'; readonly id: string }
  | { readonly kind: 'feature'; readonly layerId: string; readonly id: string };

/** Whether two pins name the same thing. */
export function samePin(a: PinRef, b: PinRef): boolean {
  return (
    a.kind === b.kind &&
    a.id === b.id &&
    (a.kind === 'place' || (b.kind === 'feature' && a.layerId === b.layerId))
  );
}

/**
 * The watch list of God's Eye (wave C, ADR-0075): places and features pinned, in the order pinned, kept in the link
 * (`pins=`, `p:<placeId>` and `f:<layerId>:<featureId>` joined by commas), at most `PIN_LIMIT`. A pin the link names
 * that the data does not know (a place, an overlay layer) is dropped once the data is loaded, and the link notice says so.
 */
@Injectable()
export class GodsEyePins {
  private readonly link = inject(GodsEyeLink);
  private readonly geography = inject(GeographyStore);
  private readonly catalog = inject(CatalogStore);

  /**
   * The pins as the link sets them; the echo of this page's own write keeps the list as it is. Until the geography
   * and the catalog are loaded nothing is dropped (so the link is not rewritten without its pins).
   */
  readonly pins = linkedSignal({
    source: () => ({
      link: { pins: this.link.query.pins() },
      deps: {
        places: this.geography.entities().length > 0,
        layers: new Set(this.catalog.overlays().map((o) => o.id)),
      },
    }),
    computation: this.link.writes.follow<
      { pins: string | undefined },
      { places: boolean; layers: ReadonlySet<string> },
      readonly PinRef[]
    >(({ pins }, known) =>
      parsePins(pins).flatMap((p): PinRef[] => {
        if (p.kind === 'feature') {
          return known.layers.size === 0 || known.layers.has(p.layerId) ? [p] : [];
        }
        // A former id gives its current place (ADR-0023).
        const current = this.geography.currentId(p.id);
        return !known.places || this.geography.entity(current)
          ? [{ kind: 'place', id: current }]
          : [];
      }),
    ),
  });

  /** The list is at its limit: nothing more can be pinned. */
  readonly full = computed(() => this.pins().length >= PIN_LIMIT);

  has(ref: PinRef): boolean {
    return this.pins().some((p) => samePin(p, ref));
  }

  /** Whether the pin can be pinned now (not at the limit); a pin already in the list can always be unpinned. */
  canPin(ref: PinRef): boolean {
    return this.has(ref) || !this.full();
  }

  /** Pins or unpins; a pin beyond the limit is not added. */
  toggle(ref: PinRef): void {
    if (this.has(ref)) {
      this.remove(ref);
    } else if (!this.full()) {
      this.pins.update((list) => [...list, ref]);
    }
  }

  remove(ref: PinRef): void {
    this.pins.update((list) => list.filter((p) => !samePin(p, ref)));
  }

  clear(): void {
    this.pins.set([]);
  }

  /** The parts of the link's `pins` that are not in the list (for the link notices, once the data has loaded). */
  linkProblems(): string[] {
    const parts = (this.link.query.pins() ?? '').split(',').filter((part) => part);
    return [...new Set(parts)].filter((part) => {
      const pin = parsePin(part);
      return (
        !pin ||
        !this.has(pin.kind === 'place' ? { ...pin, id: this.geography.currentId(pin.id) } : pin)
      );
    });
  }

  /** Its part of the link: `pins` (null when none). */
  params(): Record<string, string | null> {
    return { pins: formatPins(this.pins()) };
  }

  /** Follows the link's `pins` (an effect of the page): the list is read, so the link's pins are taken in. */
  followLink(): void {
    this.pins();
  }
}
