import { BasemapOption } from '../app/core/config/app-config.constants';

/**
 * The two basemaps of the app (ADR-0019): the self-hosted archive under `baseUrl` (written by
 * `Locatrix.Cli basemap`), falling back to OpenFreeMap's public styles, then to boundaries only.
 * Moving the basemap to another host is a change of `baseUrl`. The flavors here are the light theme's; in dark mode
 * (D12) each self-hosted source draws its dark counterpart (`DARK_FLAVOR` in utils/basemap-style.ts: `white` → `black`,
 * `light` → `dark`) from the same archive; the OpenFreeMap fallbacks stay light.
 */
export function basemapsAt(baseUrl: string): readonly BasemapOption[] {
  return [
    {
      id: 'light',
      label: $localize`:Name of the plain basemap in God's Eye@@core.basemap.light:Light`,
      sources: [
        { kind: 'pmtiles', baseUrl, flavor: 'white' },
        { kind: 'style', url: 'https://tiles.openfreemap.org/styles/positron' },
      ],
    },
    {
      id: 'detailed',
      label: $localize`:Name of the basemap with streets, places and 3D buildings in God's Eye@@core.basemap.detailed:Detailed`,
      sources: [
        { kind: 'pmtiles', baseUrl, flavor: 'light', buildings3d: true },
        { kind: 'style', url: 'https://tiles.openfreemap.org/styles/liberty' },
      ],
      hint: $localize`:Tip shown when the detailed basemap is selected@@core.basemap.detailedHint:Zoom in past street level and tilt the map (right-drag or Ctrl+drag) to see 3D buildings.`,
      godsEyeDefault: true,
    },
  ];
}
