import { isIconName } from '../../../core/config/icons.constants';
import { LiveLayerInfo } from '../../../interfaces/catalog';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { THING_ICONS } from '../../../shared/indicators/thing-icons';
import { TOPIC_ICONS } from '../../../shared/indicators/topic-icons';
import { testDataset, testOverlay } from '../../../testing/fake-data-source';
import {
  ALL_ICONS,
  filterIcons,
  iconUses,
  lookItems,
  overlayRows,
  topicGroups,
  useCount,
} from './icon-gallery';

const live = (feed: string): LiveLayerInfo => ({
  id: `xx-${feed}`,
  countryCode: 'XX',
  title: 'Events now',
  sourceIds: ['src'],
  url: 'https://example.org',
  kind: 'points',
  feed,
  refreshSeconds: 60,
});

describe('icon gallery lists', () => {
  it('lists every icon once and finds it by its name or its use', () => {
    expect(new Set(ALL_ICONS).size).toBe(ALL_ICONS.length);
    expect(ALL_ICONS.every(isIconName)).toBe(true);
    const uses = iconUses([], [], []);
    expect(filterIcons('', uses)).toEqual(ALL_ICONS);
    expect(filterIcons('bus directions', uses)).toContain('directions_bus');
    expect(filterIcons('pharmacy', uses)).toContain(THING_ICONS['pharmacy']);
    expect(filterIcons('no such icon', uses)).toEqual([]);
  });

  it('counts the uses of the tables, the live feeds, the modes and the catalog', () => {
    const overlay = testOverlay({ style: { icon: 'tram' } });
    const uses = iconUses([overlay], [live('usgs-geojson'), live('unknown')], ['tram', 'other']);
    const tram = uses.get('tram')!;
    expect(tram).toContainEqual({ table: 'thing', words: ['tram'] });
    expect(tram).toContainEqual({ table: 'transit', words: ['tram'] });
    expect(tram).toContainEqual({ table: 'catalog', words: [overlay.id] });
    expect(useCount(tram)).toBe(tram.flatMap((u) => u.words).length);
    const tables = [...uses.values()].flat();
    const words = (table: string) =>
      tables.filter((u) => u.table === table).flatMap((u) => u.words);
    expect(words('live')).toEqual(['usgs-geojson']);
    expect(words('topic').sort()).toEqual(Object.keys(TOPIC_ICONS).sort());
  });

  it('gives a layer a mark per kind, with the colours of its legend and the reason of its icon', () => {
    const [row] = overlayRows([
      testOverlay({
        style: {
          colorBy: 'kind',
          categories: [
            { value: 'tram', label: 'Tram stop' },
            { value: 'x', label: 'Named', icon: 'train' },
            { value: 'y', label: 'Plain' },
          ],
        },
      }),
    ]);
    expect(row.marks.map((m) => [m.label, m.icon, m.match?.reason])).toEqual([
      ['Tram stop', 'tram', 'word'],
      ['Named', 'train', 'declared'],
      ['Plain', null, 'none'],
    ]);
    expect(new Set(row.marks.map((m) => m.color)).size).toBe(3);
  });

  it('gives an area no icon and no reason, and a layer without kinds one mark', () => {
    const [row] = overlayRows([testOverlay({ id: 'xx-lakes', geometry: 'polygon', style: {} })]);
    expect(row.marks).toHaveLength(1);
    expect(row.marks[0]).toMatchObject({ label: null, icon: null, match: null });
    expect(row.list.reason).toBe('word');
  });

  it('asks for a look at what is missing first, then at what fell back', () => {
    const rows = overlayRows([
      testOverlay({ id: 'xx-things', title: 'Things', style: {} }),
      testOverlay({ id: 'xx-hospitals', title: 'Hospitals', style: { icon: 'no-such-icon' } }),
      testOverlay({ id: 'xx-pharmacies', title: 'Pharmacies', style: {} }),
    ]);
    const items = lookItems(
      rows,
      [live('usgs-geojson'), live('unknown')],
      [
        { id: 'environment', name: 'Environment' },
        { id: 'brand-new', name: 'Brand new' },
      ],
    );
    expect(items.map((i) => [i.problem, i.name, i.missing])).toEqual([
      ['unknown', 'Hospitals', 'no-such-icon'],
      ['unknownFeed', 'Events now', 'unknown'],
      ['noCategoryIcon', 'Brand new', undefined],
      ['plain', 'Things', undefined],
      ['category', 'Things', undefined],
    ]);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });

  it('groups the indicators of a category by the word that decided, once each', () => {
    const dataset = testDataset();
    const indicator = (id: string) => ({ ...dataset.indicators[0], id, name: id });
    const of = (...ids: string[]) =>
      testDataset({ category: 'health', indicators: ids.map(indicator) });
    const [group, ...rest] = topicGroups([
      of('dentists', 'something'),
      of('dentists', 'dentists_per_capita', 'other_thing'),
    ]);
    expect(rest).toEqual([]);
    expect(group).toMatchObject({ category: 'health', total: 4, byCategory: 2 });
    expect(group.matches.map((m) => [m.key, m.match.icon, m.indicators.map((i) => i.id)])).toEqual([
      ['', categoryIcon('health'), ['something', 'other_thing']],
      ['dentist', TOPIC_ICONS['dentist'], ['dentists', 'dentists_per_capita']],
    ]);
  });

  it('lists an indicator under each icon its datasets give it', () => {
    const dataset = testDataset();
    const of = (id: string) =>
      testDataset({
        id,
        category: 'transport',
        indicators: [{ ...dataset.indicators[0], id: 'km-in-use', name: 'In use' }],
      });
    const [group] = topicGroups([of('xx-road-programme'), of('xx-things'), of('xx-more-things')]);
    expect(group).toMatchObject({ total: 2, byCategory: 1 });
    expect(
      group.matches.map((m) => [m.match.icon, m.match.ofDataset, m.indicators.length]),
    ).toEqual([
      [categoryIcon('transport'), undefined, 1],
      ['road', true, 1],
    ]);
  });
});
