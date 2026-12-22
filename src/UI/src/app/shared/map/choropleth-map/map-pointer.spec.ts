import { Map as MapLibreMap } from 'maplibre-gl';
import { mapPopup } from './map-pointer';

/** A map as far as a popup knows it when it opens: only its container. */
const mapIn = (container: HTMLElement) => ({ getContainer: () => container }) as MapLibreMap;

describe('the map’s hover card (mapPopup)', () => {
  /** Opens the popup as MapLibre does: the element is in its own map's container, then `open` fires. */
  function open(popup: ReturnType<typeof mapPopup>, own: HTMLElement): HTMLElement {
    const card = document.createElement('div');
    own.append(card);
    vi.spyOn(popup, 'getElement').mockReturnValue(card);
    popup.fire('open');
    return card;
  }

  it('stays in its own map without a partner', () => {
    const own = document.createElement('div');
    expect(open(mapPopup(), own).parentElement).toBe(own);
    expect(
      open(
        mapPopup(() => null),
        own,
      ).parentElement,
    ).toBe(own);
  });

  it('shows in the partner’s map, which no divider clips', () => {
    const own = document.createElement('div');
    const partner = document.createElement('div');
    expect(
      open(
        mapPopup(() => mapIn(partner)),
        own,
      ).parentElement,
    ).toBe(partner);
  });
});
