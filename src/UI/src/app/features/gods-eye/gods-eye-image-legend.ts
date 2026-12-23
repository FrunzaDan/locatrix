import { formatUtcDate } from '../../core/i18n/format';
import { FooterLayer } from '../../shared/export/image-credits';
import { featureIcon, thingIcon } from '../../shared/indicators/thing-icons';
import { LiveLayerView } from '../../shared/live/live-layer.service';
import { windowText } from '../../shared/live/live-summary';
import { MapMark } from '../../shared/map/choropleth-map/marker-canvas';
import { groupsPoints } from '../../shared/map/choropleth-map/feature-kinds';
import { MapFeatureLayer } from '../../shared/map/choropleth-map/map-types';
import { classRangeText, drawnIcons, OTHER_COLOR } from '../../shared/map/overlay-format';
import { kindsShownText } from '../../shared/map/overlay-kinds';
import { REACH_HOURS, TrainReach } from '../../shared/timetable/train-reach';
import { OverlayEntry } from './overlay-entry';
import { durationText, REACH_COLORS } from './station/station-map';
import { TRAIN_COLOR } from './timetable/timetable-clock.service';
import { clockText } from '../../shared/timetable/timetable-days';
import { MAP_INK } from '../../core/theme/palette';
import { modeColors, modeName } from './transit/transit-map';

/**
 * The layers of God's Eye in a downloaded image's footer: the marks the map draws, with the words of the layer panel's
 * legends. Pure functions; what is switched off, or not drawn at the image's zoom, is left out by the caller or here.
 */

type Shape = MapMark['shape'];
type Mark = FooterLayer['marks'][number];

const SHAPES: Readonly<Record<MapFeatureLayer['kind'], Shape>> = {
  point: 'disc',
  line: 'line',
  polygon: 'area',
};

/** An overlay: one mark, or one per kind, class or band shown. */
export function overlayImageLegend(entry: OverlayEntry): FooterLayer {
  const { info, measure, measureBands, measureScale, year } = entry;
  const icons = drawnIcons(info);
  const mark = (
    color: string,
    label?: string,
    properties: Readonly<Record<string, string>> = {},
  ): Mark => ({
    shape: SHAPES[info.geometry],
    color,
    icon: featureIcon(icons, properties),
    ...(label === undefined ? {} : { label }),
  });
  const title = [info.title, ...(year ? [year] : []), ...(measure ? [measure.name] : [])].join(
    ', ',
  );
  const missing =
    entry.measureMissing > 0
      ? [
          mark(
            OTHER_COLOR,
            $localize`:Legend entry in a downloaded map image, for the features of a layer without a value@@exports.image.noValue:No value`,
          ),
        ]
      : [];
  if (measureBands) {
    return {
      title,
      marks: [...measureBands.map((b) => mark(b.color, `${b.label} · ${b.range}`)), ...missing],
    };
  }
  if (measure && measureScale) {
    return {
      title,
      marks: [
        ...measureScale.classes.map((c) => mark(c.color, classRangeText(measure, c.from, c.to))),
        ...missing,
      ],
    };
  }
  const property = info.style.colorBy ?? '';
  const shown = kindsShownText(entry);
  const size = info.properties.find((p) => p.id === info.style.sizeBy)?.name;
  const notes = [
    ...(shown ? [shown] : []),
    ...(size
      ? [
          $localize`:Note in a downloaded map image, what the size of a layer's marks shows; SIZE is the name of a value, e.g. installed power@@exports.image.size:Drawn larger for a larger value of: ${size}:size:`,
        ]
      : []),
  ];
  return {
    title,
    marks:
      entry.kinds.length > 0
        ? entry.kinds
            .filter((k) => k.count !== 0 && !entry.hidden.includes(k.value))
            .map((k) => mark(k.color, k.label, { [property]: k.value }))
        : [mark(entry.color ?? OTHER_COLOR)],
    ...(notes.length > 0 ? { notes } : {}),
  };
}

/** The words every scheduled layer shares: what its arrow and its dashed line are. */
function scheduledMarks(color: string, onWay: boolean): readonly Mark[] {
  return [
    {
      shape: 'arrow',
      color,
      label: $localize`:Legend entry in a downloaded map image, the arrow on a scheduled train or bus@@exports.image.arrow:Arrow: the way to the next stop`,
    },
    {
      shape: 'dashes',
      color,
      label: onWay
        ? $localize`:Legend entry in a downloaded map image, the dashed line of a scheduled train or bus drawn on its track or route@@exports.image.way:The way between its two stops; a straight line where it is not known`
        : $localize`:Legend entry in a downloaded map image, the dashed line of a scheduled train or bus@@exports.image.straight:Straight line between its two stops, not the way it takes`,
    },
  ];
}

/** The scheduled trains at the clock's date and time, by the timetable. */
export function trainsImageLegend(date: string, time: string, onTracks: boolean): FooterLayer {
  return {
    title: $localize`:Heading in a downloaded map image with scheduled trains@@exports.image.trains:Trains by the timetable on ${formatUtcDate(date)}:date: at ${time}:time:, not live`,
    marks: [
      {
        shape: 'disc',
        color: TRAIN_COLOR,
        icon: 'train',
        label: $localize`:Legend entry in a downloaded map image, a scheduled train@@exports.image.train:Train`,
      },
      ...scheduledMarks(TRAIN_COLOR, onTracks),
    ],
  };
}

/** The scheduled city vehicles, by mode, at the same clock, and the stops when the map shows them. */
export function transitImageLegend(
  modes: readonly string[],
  date: string,
  time: string,
  onRoutes: boolean,
  stops = false,
): FooterLayer {
  const colors = modeColors(modes);
  return {
    title: $localize`:Heading in a downloaded map image with scheduled city buses and trams@@exports.image.transit:City transit by the timetables on ${formatUtcDate(date)}:date: at ${time}:time:, not live`,
    marks: [
      ...modes.map((mode) => ({
        shape: 'disc' as const,
        color: colors[mode],
        icon: thingIcon(mode),
        label: modeName(mode),
      })),
      ...(stops
        ? [
            {
              shape: 'ring' as const,
              color: MAP_INK.hatch,
              label: $localize`:Legend of the rings on the map, bus and tram stops@@cityStop.panel.legend:City stop`,
            },
          ]
        : []),
      // In no mode's colour: they are said once for all.
      ...scheduledMarks(OTHER_COLOR, onRoutes),
    ],
  };
}

/** The stations reached by train, by the hours it takes, without the hours switched off. */
export function reachImageLegend(reach: TrainReach, hidden: readonly string[]): FooterLayer {
  return {
    title: $localize`:Heading in a downloaded map image with the stations reached by train from one station@@exports.image.reach:Stations reached by train from ${reach.from.name}:station:, from ${clockText(reach.seconds)}:time: on ${formatUtcDate(reach.date)}:date:, by the timetable`,
    marks: REACH_HOURS.filter((h) => !hidden.includes(String(h))).map((h) => ({
      shape: 'disc',
      color: REACH_COLORS[String(h)],
      icon: 'train',
      label: `${h - 1} – ${durationText(h * 3600)}`,
    })),
  };
}

/** A live layer: its adapter's mark and key, and the window it shows. */
export function liveImageLegend(view: LiveLayerView, ink: string): FooterLayer {
  return {
    title: view.window ? `${view.info.title}, ${windowText(view.window)}` : view.info.title,
    marks: [
      { shape: 'ring', color: ink, icon: view.adapter.icon, label: view.adapter.mapKey.trim() },
    ],
  };
}

/** The line that explains the numbers on the map, when a layer drawn can have them. */
export function groupsImageLegend(layers: readonly MapFeatureLayer[]): readonly FooterLayer[] {
  return layers.some(groupsPoints)
    ? [
        {
          title: $localize`:Line in a downloaded map image on whose map points close together are drawn as one circle with their number@@exports.image.groups:A circle with a number stands for that many points close together.`,
          marks: [],
        },
      ]
    : [];
}
