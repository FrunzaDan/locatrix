import { ICONS, IconName, MORE_ICON_NAMES } from '../../../core/config/icons.constants';
import { DatasetInfo, LiveLayerInfo, OverlayInfo } from '../../../interfaces/catalog';
import {
  CATEGORY_ICONS,
  categoryIcon,
  FALLBACK_CATEGORY_ICON,
} from '../../../shared/indicators/data-icons';
import {
  explainOverlay,
  featureIcon,
  IconMatch,
  THING_ICONS,
  thingIcon,
} from '../../../shared/indicators/thing-icons';
import { explainIndicator, TOPIC_ICONS } from '../../../shared/indicators/topic-icons';
import { liveFeedAdapter } from '../../../shared/live/live-feed-adapters';
import { drawnIcons, OTHER_COLOR, overlayColors } from '../../../shared/map/overlay-format';

/**
 * What the icon gallery lists, read from the app's icon tables and the published catalog: nothing here names an icon, a
 * layer or a topic, so a new one is in the gallery as soon as it is in the app.
 */

/** Every icon of the app, by name. */
export const ALL_ICONS: readonly IconName[] = [
  ...(Object.keys(ICONS) as (keyof typeof ICONS)[]),
  ...MORE_ICON_NAMES,
].sort();

/** The tables that give something its icon. */
export type IconTable = 'thing' | 'topic' | 'category' | 'live' | 'transit' | 'catalog';

export interface IconUse {
  readonly table: IconTable;
  /** What has the icon there: the table's words, a feed's kind, a layer's id. */
  readonly words: readonly string[];
}

/** Where the tables use each icon; an icon without an entry is named by a page's own code only. */
export function iconUses(
  overlays: readonly OverlayInfo[],
  live: readonly LiveLayerInfo[],
  modes: readonly string[],
): ReadonlyMap<IconName, readonly IconUse[]> {
  const declared = overlays.flatMap((o) => {
    const { whole, values } = explainOverlay(o);
    return [
      { word: o.id, match: whole },
      ...values.map((v) => ({ word: `${o.id}: ${v.value}`, match: v })),
    ].flatMap(({ word, match }): [string, IconName | null][] =>
      match.reason === 'declared' ? [[word, match.icon]] : [],
    );
  });
  const tables: readonly (readonly [IconTable, readonly (readonly [string, IconName | null])[]])[] =
    [
      ['thing', Object.entries(THING_ICONS)],
      ['topic', Object.entries(TOPIC_ICONS)],
      ['category', Object.entries(CATEGORY_ICONS)],
      ['live', live.map((l) => [l.feed, liveFeedAdapter(l.feed)?.icon ?? null] as const)],
      ['transit', modes.map((mode) => [mode, thingIcon(mode)] as const)],
      ['catalog', declared],
    ];
  const uses = new Map<IconName, IconUse[]>();
  for (const [table, entries] of tables) {
    const words = new Map<IconName, Set<string>>();
    for (const [word, icon] of entries) {
      if (icon) {
        words.set(icon, (words.get(icon) ?? new Set()).add(word));
      }
    }
    for (const [icon, own] of words) {
      uses.set(icon, [...(uses.get(icon) ?? []), { table, words: [...own] }]);
    }
  }
  return uses;
}

export function useCount(uses: readonly IconUse[] | undefined): number {
  return (uses ?? []).reduce((sum, use) => sum + use.words.length, 0);
}

/** The icons whose name or uses hold every word of `query`. */
export function filterIcons(
  query: string,
  uses: ReadonlyMap<IconName, readonly IconUse[]>,
): readonly IconName[] {
  const words = query
    .toLowerCase()
    .split(/[\s_]+/)
    .filter(Boolean);
  return ALL_ICONS.filter((name) => {
    const text = [name, ...(uses.get(name) ?? []).flatMap((u) => u.words)].join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** One mark of a layer: all its features, or those of one value of its category property. */
export interface OverlayMark {
  /** The value's label; null for a layer drawn alike. */
  readonly label: string | null;
  readonly value: string | null;
  /** The colour the map gives it (light theme). */
  readonly color: string;
  /** The icon the map draws in it; null: a plain point, line or area. */
  readonly icon: IconName | null;
  /** Why; null where the map draws no icon on this kind of layer. */
  readonly match: IconMatch | null;
}

export interface OverlayRow {
  readonly info: OverlayInfo;
  /** Its icon in lists and headings. */
  readonly list: IconMatch;
  readonly marks: readonly OverlayMark[];
}

/** Every layer with its marks in the colours and with the icons the map draws. */
export function overlayRows(overlays: readonly OverlayInfo[]): readonly OverlayRow[] {
  return overlays.map((info) => {
    const { whole, values, list } = explainOverlay(info);
    const colors = overlayColors(info, overlays);
    const icons = drawnIcons(info);
    const mark = (value: string | null, color: string, match: IconMatch, label: string | null) => {
      const property = info.style.colorBy;
      const icon = featureIcon(icons, property ? { [property]: value } : {});
      return {
        label,
        value,
        color,
        icon,
        // A line or an area says nothing by having no icon; a point does.
        match: icon || info.geometry === 'point' ? match : null,
      };
    };
    return {
      info,
      list,
      marks:
        colors.categories.length > 0
          ? (info.style.categories ?? []).map((c, i) =>
              mark(c.value, colors.categories[i].color, values[i] ?? whole, c.label),
            )
          : [mark(null, colors.single ?? OTHER_COLOR, whole, null)],
    };
  });
}

/** Something without an icon of its own, or with one the app lacks. */
export interface LookItem {
  readonly key: string;
  readonly problem: 'unknown' | 'plain' | 'category' | 'noCategoryIcon' | 'unknownFeed';
  readonly name: string;
  readonly code: string;
  /** The icon or feed kind the app does not have. */
  readonly missing?: string;
}

const PROBLEMS: readonly LookItem['problem'][] = [
  'unknown',
  'unknownFeed',
  'noCategoryIcon',
  'plain',
  'category',
];

/** What someone should look at, the missing first. */
export function lookItems(
  rows: readonly OverlayRow[],
  live: readonly LiveLayerInfo[],
  categories: readonly { readonly id: string; readonly name: string }[],
): readonly LookItem[] {
  const items: LookItem[] = [];
  for (const { info, list, marks } of rows) {
    const { whole, values } = explainOverlay(info);
    const named = { name: info.title, code: info.id };
    const unknown = [whole, ...values].flatMap((m) => m.unknown ?? []);
    for (const missing of new Set(unknown)) {
      items.push({ key: `${info.id}/${missing}`, problem: 'unknown', ...named, missing });
    }
    const plain = info.geometry === 'point' ? marks.filter((m) => m.icon === null) : [];
    for (const mark of plain) {
      items.push({
        key: `${info.id}:${mark.value ?? ''}`,
        problem: 'plain',
        name: mark.label === null ? info.title : `${info.title}: ${mark.label}`,
        code: mark.value === null ? info.id : `${info.id}: ${mark.value}`,
      });
    }
    if (list.reason === 'category') {
      items.push({ key: `${info.id}/list`, problem: 'category', ...named });
    }
  }
  for (const layer of live.filter((l) => !liveFeedAdapter(l.feed))) {
    items.push({
      key: layer.id,
      problem: 'unknownFeed',
      name: layer.title,
      code: layer.id,
      missing: layer.feed,
    });
  }
  for (const { id, name } of categories) {
    if (categoryIcon(id) === FALLBACK_CATEGORY_ICON) {
      items.push({ key: `category/${id}`, problem: 'noCategoryIcon', name, code: id });
    }
  }
  return items.sort((a, b) => PROBLEMS.indexOf(a.problem) - PROBLEMS.indexOf(b.problem));
}

/** The indicators of a category that have the same icon for the same reason. */
export interface TopicMatch {
  /** The word that decided ('*' before one of the dataset's id); '' for the category's own icon. */
  readonly key: string;
  readonly match: IconMatch & { readonly icon: IconName };
  readonly indicators: readonly { readonly id: string; readonly name: string }[];
}

export interface TopicGroup {
  readonly category: string;
  readonly total: number;
  /** How many keep their category's icon: no word of theirs is in the tables. */
  readonly byCategory: number;
  /** Those by category first, then the words with most indicators. */
  readonly matches: readonly TopicMatch[];
}

/**
 * Every indicator of the catalog under the word that gave it its icon, by category. One that several datasets have is
 * listed once, unless their ids give it different icons.
 */
export function topicGroups(datasets: readonly DatasetInfo[]): readonly TopicGroup[] {
  interface Listed {
    readonly match: TopicMatch['match'];
    readonly indicators: Map<string, string>;
  }
  const categories = new Map<string, Map<string, Listed>>();
  for (const { id: datasetId, category, indicators } of datasets) {
    const byWord = categories.get(category) ?? new Map<string, Listed>();
    categories.set(category, byWord);
    for (const { id, name } of indicators) {
      const match = explainIndicator(id, category, datasetId);
      const key = match.reason === 'word' ? `${match.ofDataset ? '*' : ''}${match.word}` : '';
      const listed = byWord.get(key) ?? { match, indicators: new Map<string, string>() };
      byWord.set(key, listed);
      if (!listed.indicators.has(id)) {
        listed.indicators.set(id, name);
      }
    }
  }
  return [...categories].map(([category, byWord]) => {
    const matches = [...byWord]
      .map(([key, { match, indicators }]) => ({
        key,
        match,
        indicators: [...indicators].map(([id, name]) => ({ id, name })),
      }))
      .sort(
        (a, b) =>
          Number(b.key === '') - Number(a.key === '') || b.indicators.length - a.indicators.length,
      );
    return {
      category,
      total: matches.reduce((sum, m) => sum + m.indicators.length, 0),
      byCategory: byWord.get('')?.indicators.size ?? 0,
      matches,
    };
  });
}
