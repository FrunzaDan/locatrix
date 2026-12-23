import { isIconName } from '../../core/config/icons.constants';
import { OverlayInfo } from '../../interfaces/catalog';
import {
  explainOverlay,
  featureIcon,
  overlayFeatureIcons,
  overlayIcon,
  singular,
  THING_ICONS,
  thingIcon,
} from './thing-icons';

describe('thing icons', () => {
  const overlay = (
    id: string,
    style: OverlayInfo['style'] = {},
  ): Pick<OverlayInfo, 'id' | 'style' | 'category'> => ({ id, style, category: 'transport' });
  const kinds = (...values: string[]): OverlayInfo['style'] => ({
    colorBy: 'kind',
    categories: values.map((value) => ({ value, label: value })),
  });

  it('names only icons the app has', () => {
    for (const [kind, name] of Object.entries(THING_ICONS)) {
      expect(isIconName(name), kind).toBe(true);
    }
    expect(thingIcon('tram')).toBe('tram');
    expect(thingIcon('toString')).toBeNull();
    expect(thingIcon(undefined)).toBeNull();
  });

  it('reads the kind of thing from whole words of the id, in the plural too', () => {
    expect(overlayFeatureIcons(overlay('xx-osm-pharmacies-points'))).toBe('local_pharmacy');
    expect(overlayFeatureIcons(overlay('xx-osm-hospitals-points'))).toBe('local_hospital');
    expect(overlayFeatureIcons(overlay('xx-service-areas'))).toBe('local_cafe');
    expect(overlayFeatureIcons(overlay('xx-bus-stops'))).toBe('directions_bus');
    // "Broads" is not a road, "firms" is not a fire.
    expect(overlayFeatureIcons(overlay('xx-broads-firms'))).toBeNull();
  });

  it('puts a word in the singular', () => {
    expect(['pharmacies', 'buses', 'creches', 'houses', 'dams', 'glass'].map(singular)).toEqual([
      'pharmacy',
      'bus',
      'creche',
      'house',
      'dam',
      'glass',
    ]);
  });

  it('takes the longer of two kinds in the same words', () => {
    expect(overlayFeatureIcons(overlay('xx-wastewater-plants'))).toBe('water_pump');
    expect(overlayFeatureIcons(overlay('xx-wastewater-agglomerations'))).toBe('location_city');
    expect(overlayFeatureIcons(overlay('xx-bus-stations'))).toBe('directions_bus');
  });

  it('says why each icon was picked', () => {
    const { whole, values, list } = explainOverlay(
      overlay('xx-stops', {
        icon: 'from-a-later-build',
        colorBy: 'kind',
        categories: [
          { value: 'tram', label: 'Tram' },
          { value: 'pier', label: 'Pier', icon: 'directions_boat' },
          { value: 'other', label: 'Other' },
        ],
      }),
    );
    expect(whole).toEqual({ icon: null, reason: 'none', unknown: 'from-a-later-build' });
    expect(values).toEqual([
      { value: 'tram', icon: 'tram', reason: 'word', word: 'tram' },
      { value: 'pier', icon: 'directions_boat', reason: 'declared' },
      { value: 'other', icon: null, reason: 'none', unknown: 'from-a-later-build' },
    ]);
    expect(list).toEqual({ icon: 'tram', reason: 'word', word: 'tram' });
    expect(explainOverlay(overlay('xx-other')).list).toEqual({
      icon: 'directions_bus',
      reason: 'category',
    });
  });

  it('gives each category its own icon', () => {
    const icons = overlayFeatureIcons(overlay('xx-stops', kinds('bus', 'tram', 'pier')));
    expect(featureIcon(icons, { kind: 'tram' })).toBe('tram');
    expect(featureIcon(icons, { kind: 'pier' })).toBeNull();
    expect(featureIcon(icons, {})).toBeNull();
  });

  it('keeps one icon when the categories say nothing more', () => {
    expect(overlayFeatureIcons(overlay('xx-dams', kinds('A', 'B')))).toBe('valve');
    expect(overlayFeatureIcons(overlay('xx-schools', kinds('primary', 'high-school')))).toBe(
      'school',
    );
  });

  it('does not guess for an id that names two things', () => {
    expect(overlayFeatureIcons(overlay('xx-fuel-parking', kinds('F', 'P')))).toBeNull();
  });

  it('stands for a layer of several things by the first, and by its category only when nothing is known', () => {
    expect(overlayIcon(overlay('xx-fuel-parking'))).toBe('local_gas_station');
    expect(overlayIcon(overlay('xx-parking-fuel'))).toBe('local_parking');
    expect(overlayIcon(overlay('xx-stops', kinds('pier', 'tram', 'bus')))).toBe('tram');
    expect(overlayIcon(overlay('xx-other'))).toBe('directions_bus');
  });

  it("takes the catalog's own icons first, and ignores one it does not have", () => {
    expect(overlayFeatureIcons(overlay('xx-hospitals', { icon: 'school' }))).toBe('school');
    expect(overlayFeatureIcons(overlay('xx-hospitals', { icon: 'from-a-later-build' }))).toBe(
      'local_hospital',
    );
    const icons = overlayFeatureIcons(
      overlay('xx-fuel-parking', {
        colorBy: 'type',
        categories: [
          { value: 'F', label: 'Fuel', icon: 'local_gas_station' },
          { value: 'P', label: 'Parking', icon: 'local_parking' },
        ],
      }),
    );
    expect(featureIcon(icons, { type: 'P' })).toBe('local_parking');
  });
});
