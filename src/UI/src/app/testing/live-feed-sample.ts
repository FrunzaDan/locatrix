/**
 * A USGS summary feed for the live-layer tests (ADR-0050), real values only: the first three events of
 * `all_hour.geojson` as fetched on 2026-12-05 (Alaska, outside any Romanian box), and the two strongest Romanian events
 * of the published `earthquakes` overlay (ComCat: Vrancea 1977, Buzău 1986) in the feed's shape (depth as the third
 * coordinate). Their times are their real origin times.
 */
export const USGS_FEED_SAMPLE = {
  type: 'FeatureCollection',
  metadata: { generated: 1796428816000, title: 'USGS All Earthquakes, Past Hour', count: 5 },
  features: [
    {
      type: 'Feature',
      properties: {
        mag: 2.7,
        place: '31 km N of Paxson, Alaska',
        time: 1796428698852,
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/aka2026yahiql',
        type: 'earthquake',
        title: 'M 2.7 - 31 km N of Paxson, Alaska',
      },
      geometry: { type: 'Point', coordinates: [-145.533, 63.367, 0.6] },
      id: 'aka2026yahiql',
    },
    {
      type: 'Feature',
      properties: {
        mag: 1.8,
        place: '72 km WNW of Aleneva, Alaska',
        time: 1796428509327,
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/aka2026yahfru',
        type: 'earthquake',
        title: 'M 1.8 - 72 km WNW of Aleneva, Alaska',
      },
      geometry: { type: 'Point', coordinates: [-154.031, 58.327, 77.6] },
      id: 'aka2026yahfru',
    },
    {
      type: 'Feature',
      properties: {
        mag: 3.7,
        place: '41 km SSW of Covenant Life, Alaska',
        time: 1796428249813,
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/aka2026yahchd',
        type: 'earthquake',
        title: 'M 3.7 - 41 km SSW of Covenant Life, Alaska',
      },
      geometry: { type: 'Point', coordinates: [-136.207, 59.053, 2.5] },
      id: 'aka2026yahchd',
    },
    {
      type: 'Feature',
      properties: {
        mag: 7.5,
        place: '2 km N of Spulber, Romania',
        time: 226351314000,
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/usp0000mtc',
        type: 'earthquake',
        title: 'M 7.5 - 2 km N of Spulber, Romania',
      },
      geometry: { type: 'Point', coordinates: [26.761, 45.772, 94] },
      id: 'usp0000mtc',
    },
    {
      type: 'Feature',
      properties: {
        mag: 7.2,
        place: '7 km NNE of Ca?oca, Romania',
        time: 525821315000,
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/usp0002xpm',
        type: 'earthquake',
        title: 'M 7.2 - 7 km NNE of Ca?oca, Romania',
      },
      geometry: { type: 'Point', coordinates: [26.316, 45.547, 132.3] },
      id: 'usp0002xpm',
    },
  ],
} as const;
