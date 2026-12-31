import { Signal, signal, untracked, WritableSignal } from '@angular/core';
import { Map as MapLibreMap, Popup } from 'maplibre-gl';
import { MapKeyBinding, mapKeyAction } from '../map-keys';
import { placeSummary, stepPlace } from '../map-places';
import { choose, MapSelection } from './map-pointer';
import { MapSpots } from './map-spots';
import { nameIn } from './map-types';
import { PlaceText } from './place-text';

/**
 * Keyboard use of the map (WCAG 2.2 AA; see the component's class comment) and what its polite live region says.
 * MapLibre's keyboard handler (on by default) pans and zooms; this adds selection, moving between places, the centre
 * tooltip, the page's own keys and the list of keys.
 */

/** Said when the keyboard asks for the place at the centre and there is none. */
const NO_PLACE_AT_CENTRE = $localize`:Said by a screen reader when no place is under the centre mark of the map@@maps.choroplethMap.noPlaceAtCentre:No place at the centre of the map.`;

/** What the keyboard reads and where its choices go (the map's inputs, outputs and parts). */
export interface MapKeyboardHost {
  readonly selectedId: Signal<string | null>;
  /** Clicks draw (wave C): Enter and Space then select nothing (the page's drawing keys take over). */
  readonly drawing: Signal<boolean>;
  readonly extraKeys: Signal<readonly MapKeyBinding[]>;
  readonly ariaLabel: Signal<string>;
  /** The id of the element that lists the keys in words (`aria-describedby`). */
  readonly instructionsId: string;
  readonly text: PlaceText;
  readonly spots: MapSpots;
  /** The map's polite live region. */
  readonly announcement: WritableSignal<string>;
  readonly selected: MapSelection;
  /** N / P: the page selects the place and brings it into view. */
  readonly placeRequested: (id: string) => void;
  /** One of the page's own keys (the binding's first key). */
  readonly extraKey: (key: string) => void;
  /** Opens the list of keys; `returnTo` gets focus back when it closes. */
  readonly openHelp: (returnTo: HTMLElement | null) => void;
}

/** The keyboard on one map. */
export class MapKeyboard {
  /** Set while the map has focus from the keyboard: shows the focus frame, the centre mark and the keys. */
  private readonly keyboard = signal(false);
  readonly active = this.keyboard.asReadonly();
  /** The selection the live region last spoke about; undefined until the first one is seen (a deep link). */
  private spokenSelection: string | null | undefined = undefined;
  /** Set by a key that moves the camera; the next stop says what is at the centre. */
  private keyboardMove = false;
  /** The last place N or P asked for, and the place shown when it asked (see {@link handleKey}). */
  private stepRequested: { readonly from: string | null; readonly to: string } | null = null;

  constructor(private readonly host: MapKeyboardHost) {}

  /** Says which place was selected (from the map, the keyboard, a table or the search), with its value and rank. */
  saySelection(id: string | null): void {
    if (this.spokenSelection === undefined || id === this.spokenSelection) {
      this.spokenSelection = id;
      return;
    }
    this.spokenSelection = id;
    this.host.announcement.set(
      id
        ? $localize`:Said by a screen reader when a place is selected; the place is its name, value and rank@@maps.choroplethMap.selected:Selected ${untracked(() => this.host.text.summary(id))}:place:`
        : $localize`:Said by a screen reader when the map's selection is cleared@@maps.choroplethMap.selectionCleared:Selection cleared.`,
    );
  }

  /** Makes the map's canvas the keyboard's tab stop and listens to it; `popup` is the tooltip it shares. */
  register(map: MapLibreMap, popup: Popup): void {
    const canvas = map.getCanvas();
    canvas.setAttribute('role', 'application');
    canvas.setAttribute(
      'aria-roledescription',
      $localize`:What a screen reader calls the map element (its role)@@maps.choroplethMap.roleDescription:map`,
    );
    canvas.setAttribute('aria-label', this.host.ariaLabel());
    canvas.setAttribute('aria-describedby', this.host.instructionsId);
    let centre: string | null = null;
    // The last centre message said: a later message (a selection, N / P) is newer news than the centre.
    let centreSaid: string | null = null;
    // Shows the tooltip of what is under the centre mark; says it when asked to or when it changed.
    const showCentre = (speak: boolean) => {
      const spot = this.host.spots.at(map, map.project(map.getCenter()), true);
      if (spot) {
        popup.setLngLat(map.getCenter()).setDOMContent(spot.element).addTo(map);
      } else {
        popup.remove();
      }
      const key = spot?.key ?? '';
      if (speak && key !== centre) {
        centreSaid = spot
          ? $localize`:Said by a screen reader, what is under the centre mark of the map@@maps.choroplethMap.centre:Centre of the map: ${spot.text}:place:`
          : NO_PLACE_AT_CENTRE;
        this.host.announcement.set(centreSaid);
      }
      centre = key;
    };
    // Keyboard use starts with focus from Tab (:focus-visible) or with the first key after a click.
    const startKeyboard = () => {
      if (!this.keyboard()) {
        this.keyboard.set(true);
        centre = null;
        showCentre(true);
      }
    };
    canvas.addEventListener('focus', () => {
      if (focusVisible(canvas)) {
        startKeyboard();
      }
    });
    canvas.addEventListener('blur', () => {
      this.keyboard.set(false);
      this.host.spots.leave();
      popup.remove();
    });
    canvas.addEventListener('pointerdown', () => this.keyboard.set(false));
    map.on('moveend', () => {
      const moved = this.keyboardMove;
      this.keyboardMove = false;
      if (this.keyboard() && document.activeElement === canvas) {
        showCentre(moved);
      }
    });
    // Boundaries and tiles can finish rendering after focus or after a move; whatever is under the centre mark then is
    // said once when it differs from what was last said (an unchanged centre stays quiet), unless something else was
    // said since the last centre message: a selection made meanwhile is not talked over (the tooltip still updates).
    map.on('idle', () => {
      if (this.keyboard() && document.activeElement === canvas) {
        showCentre(centreSaid === null || this.host.announcement() === centreSaid);
      }
    });
    canvas.addEventListener('keydown', (event) => {
      if (
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key !== 'Tab' &&
        event.key !== 'Shift'
      ) {
        startKeyboard();
      }
      if (this.handleKey(event, map, popup)) {
        event.preventDefault();
      }
    });
  }

  /** One key on the focused map; true when it was used here (MapLibre handles the camera keys itself). */
  handleKey(
    event: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>,
    map?: MapLibreMap,
    popup?: Popup,
  ): boolean {
    const action = mapKeyAction(event, this.host.extraKeys());
    switch (action) {
      case 'camera':
        this.keyboardMove = true;
        return false;
      case 'next':
      case 'previous': {
        // A second key before the page has passed the first request back steps from that request, not from the
        // place before it (the input catches up one change detection later).
        const shown = this.host.selectedId();
        const current = this.stepRequested?.from === shown ? this.stepRequested.to : shown;
        const next = stepPlace(this.host.text.keyboardOrder(), current, action === 'next' ? 1 : -1);
        if (!next) {
          this.host.announcement.set(
            $localize`:Said by a screen reader when N or P is pressed and no place has a value@@maps.choroplethMap.noPlaces:There are no places on this map yet.`,
          );
        } else if (next !== current) {
          this.stepRequested = { from: shown, to: next };
          this.host.placeRequested(next);
        }
        return true;
      }
      case 'select':
        if (map && !this.host.drawing()) {
          this.selectAtCentre(map);
        }
        return true;
      case 'close': {
        const open = !!popup?.isOpen();
        this.host.spots.leave();
        popup?.remove();
        return open;
      }
      case 'help':
        this.host.openHelp(map?.getCanvas() ?? null);
        return true;
      case 'extra': {
        const lower = event.key.toLowerCase();
        const binding = this.host
          .extraKeys()
          .find((b) => b.keys.includes(event.key) || b.keys.includes(lower));
        if (binding) {
          this.host.extraKey(binding.keys[0]);
        }
        return true;
      }
      default:
        return false;
    }
  }

  /** Enter or Space: selects the point under the centre mark (or opens the group), else the place, like a click there. */
  private selectAtCentre(map: MapLibreMap): void {
    const point = map.project(map.getCenter());
    const hit = this.host.spots.cardFeatureAt(map, point);
    if (hit?.group) {
      // It opens by zooming in (what is then at the centre is said) or as a list, which takes the focus.
      this.keyboardMove = true;
      choose(this.host.selected, hit);
      return;
    }
    if (hit) {
      const name = nameIn(hit.layer, hit.properties);
      choose(this.host.selected, hit);
      this.host.announcement.set(
        $localize`:Said by a screen reader when a place is selected; the place is its name, value and rank@@maps.choroplethMap.selected:Selected ${placeSummary(name, hit.layer.describe(hit.properties), null)}:place:`,
      );
      return;
    }
    const id = this.host.spots.placeAt(map, point);
    if (id !== undefined) {
      this.host.selected.place(id);
    } else {
      this.host.announcement.set(NO_PLACE_AT_CENTRE);
    }
  }
}

/** Whether the element shows keyboard focus (false where the selector is not supported). */
function focusVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
}
