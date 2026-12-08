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

/**
 * An EMSC FDSN event answer for the live-layer tests (owner, 2026-12-08), real values only: three features of the query
 * for the Romanian box (19.26–30.72 E, 42.61–49.27 N) over the 30 days before 2026-12-08, as fetched: the latest
 * (Vrancea area, ML 2.5), the strongest (Mw 5.3, 2026-11-18) and one in Hungary.
 */
export const EMSC_FEED_SAMPLE = {
  type: 'FeatureCollection',
  metadata: {
    count: 3,
  },
  features: [
    {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [26.9626, 46.2099, -14.6],
      },
      id: '20261207_0000016',
      properties: {
        source_id: '2100779',
        source_catalog: 'EMSC-RTS',
        lastupdate: '2026-12-07T02:34:28.339568Z',
        time: '2026-12-07T00:51:40.88Z',
        flynn_region: 'ROMANIA',
        lat: 46.2099,
        lon: 26.9626,
        depth: 14.6,
        evtype: 'ke',
        auth: 'EMSC',
        mag: 2.5,
        magtype: 'ml',
        unid: '20261207_0000016',
      },
    },
    {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [26.5612, 45.6687, -120.8],
      },
      id: '20261118_0000012',
      properties: {
        source_id: '2091371',
        source_catalog: 'EMSC-RTS',
        lastupdate: '2026-11-20T07:45:07.443128Z',
        time: '2026-11-18T00:48:55.31Z',
        flynn_region: 'ROMANIA',
        lat: 45.6687,
        lon: 26.5612,
        depth: 120.8,
        evtype: 'ke',
        auth: 'EMSC',
        mag: 5.3,
        magtype: 'mw',
        unid: '20261118_0000012',
      },
    },
    {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [20.36, 48.03, -4.0],
      },
      id: '20261117_0000359',
      properties: {
        source_id: '2091347',
        source_catalog: 'EMSC-RTS',
        lastupdate: '2026-11-18T00:06:33.457133Z',
        time: '2026-11-17T23:36:17.3Z',
        flynn_region: 'HUNGARY',
        lat: 48.03,
        lon: 20.36,
        depth: 4.0,
        evtype: 'ke',
        auth: 'BUD',
        mag: 2.5,
        magtype: 'm',
        unid: '20261117_0000359',
      },
    },
  ],
} as const;
