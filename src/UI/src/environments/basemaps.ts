import { BasemapOption } from '../app/constants/app-config.constants';

/**
 * The two basemaps of the app (ADR-0019): the self-hosted archive under `baseUrl` (written by
 * `Locatrix.Cli basemap`), falling back to OpenFreeMap's public styles, then to boundaries only.
 * Moving the basemap to another host is a change of `baseUrl`.
 */
export function basemapsAt(baseUrl: string): readonly BasemapOption[] {
  return [
    {
      id: 'light',
      label: 'Light',
      sources: [
        { kind: 'pmtiles', baseUrl, flavor: 'white' },
        { kind: 'style', url: 'https://tiles.openfreemap.org/styles/positron' },
      ],
    },
    {
      id: 'detailed',
      label: 'Detailed',
      sources: [
        { kind: 'pmtiles', baseUrl, flavor: 'light', buildings3d: true },
        { kind: 'style', url: 'https://tiles.openfreemap.org/styles/liberty' },
      ],
      hint: 'Zoom in past street level and tilt the map (right-drag or Ctrl+drag) to see 3D buildings.',
    },
  ];
}
