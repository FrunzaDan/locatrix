/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Catalog } from '../../interfaces/catalog';
import { KnowledgeArtifact } from '../../interfaces/knowledge';
import { explainOverlay, IconMatch } from './thing-icons';
import { explainIndicator, topicIcon } from './topic-icons';
import { categoryIcon } from './data-icons';

// Every overlay, indicator and concept of the published catalog against the icon tables. Skipped without the data
// (public/data is outside git). `npm run icons:report` prints each one with its icon and why it has it.

const DATA = join('public', 'data');
const read = <T>(path: string): T => JSON.parse(readFileSync(join(DATA, path), 'utf8')) as T;
const published = existsSync(join(DATA, 'catalog.json'));
const REPORT = process.env['ICONS_REPORT'] === '1';

/**
 * The words that give an indicator its icon, by the category they were found in: each pair was read with its indicators and is
 * right. A word can mean something else in another category (a firm's "birth", a school's "medical practice"), so a new pair
 * fails below until someone has looked at it.
 */
const READ: Readonly<Record<string, string>> = {
  climate: 'precipitation hot frost',
  demographics: 'population ageing marriage birth',
  economy: 'agriculture enterprise income staff turnover employee firm supermarket spending crop',
  education: 'school primary university teacher student spend kindergarten pupil lab children',
  environment: 'forest arable protected timber gas road railway water river',
  hazards: 'earthquake fire flood',
  health: 'hospital bed dental pharmacy doctor income creche laboratory spend dentist pharmacist',
  heritage: 'museum library performing performance monument',
  housing: 'permit dwelling gas',
  infrastructure: 'water heat gas sewer green street wastewater',
  labour: 'population pupil employee earning',
  land: 'arable crop agricultural pasture hayfield vineyard orchard forest water',
  safety: 'fire road',
  society: 'pension earning',
  tourism: 'accommodation bed food restaurant tourist ski',
  transport:
    'air airport aircraft rail train road waterway sea motorway fuel charging car tram bus trolleybus railway electric hybrid expressway bypass',
};

/** The same for the words of a dataset's id, which stand for its indicators whose own id names nothing. */
const READ_OF_DATASET: Readonly<Record<string, string>> = {
  demographics: 'population',
  economy: 'income firm crop',
  education: 'school',
  environment: 'protected',
  housing: 'dwelling',
  land: 'agricultural',
  society: 'income',
  transport: 'road',
};

describe.runIf(published)('icons of the published catalog', () => {
  const catalog = published
    ? read<Catalog>('catalog.json')
    : ({ overlays: [], datasets: [], countries: [] } as never);
  const indicators = [
    ...new Map(
      catalog.datasets.flatMap((d) =>
        d.indicators.map((i) => [
          `${d.category}/${d.id}/${i.id}`,
          {
            id: i.id,
            category: d.category,
            match: explainIndicator(i.id, d.category, d.id),
          },
        ]),
      ),
    ).values(),
  ];

  it('knows what every layer of points shows, and every icon the catalog names', () => {
    const wrong = (catalog.overlays ?? []).flatMap((o) => {
      const { whole, values, list } = explainOverlay(o);
      return [
        ...[whole, ...values].flatMap((m) =>
          m.unknown ? [`${o.id}: no icon "${m.unknown}"`] : [],
        ),
        ...(o.geometry === 'point' && list.reason === 'category'
          ? [`${o.id}: name an icon in its spec (style.icon) or add its kind to THING_ICONS`]
          : []),
      ];
    });
    expect([...new Set(wrong)]).toEqual([]);
  });

  it('gives indicators an icon only by a word someone has read in that category', () => {
    const unread = new Map<string, string[]>();
    for (const { id, category, match } of indicators) {
      const read = (match.ofDataset ? READ_OF_DATASET : READ)[category] ?? '';
      if (match.word !== undefined && !read.split(' ').includes(match.word)) {
        const pair = `${category}: "${match.word}"${match.ofDataset ? ' of the dataset' : ''} → ${match.icon}`;
        unread.set(pair, [...(unread.get(pair) ?? []), id]);
      }
    }
    expect(
      [...unread].map(([pair, ids]) => `${pair}: ${ids.slice(0, 5).join(', ')}`),
      'right: add the word to READ (READ_OF_DATASET); wrong: see ONLY_IN and NO_PICTURE in topic-icons.ts',
    ).toEqual([]);
  });

  it.runIf(REPORT)('prints every match', () => {
    const why = (m: IconMatch): string =>
      `${m.icon ?? 'plain point'} [${m.word ?? m.reason}${m.ofDataset ? ' of the dataset' : ''}]`;
    const lines: string[] = ['OVERLAYS'];
    for (const o of catalog.overlays ?? []) {
      const { whole, values, list } = explainOverlay(o);
      lines.push(`${o.id} (${o.geometry}): ${why(whole)}, in lists ${why(list)}`);
      lines.push(...values.map((v) => `    ${v.value}: ${why(v)}`));
    }
    const groups = new Map<string, string[]>();
    for (const { id, category, match } of indicators) {
      const key = `${category}: ${why(match)}`;
      groups.set(key, [...(groups.get(key) ?? []), id]);
    }
    const byWord = indicators.filter((i) => i.match.reason === 'word').length;
    lines.push('', `INDICATORS: ${byWord} of ${indicators.length} by a word, the rest by category`);
    for (const [key, ids] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`${key} (${ids.length}): ${ids.join(' ')}`);
    }
    for (const country of catalog.countries) {
      const path = join('knowledge', `${country.code}.json`);
      const { concepts } = existsSync(join(DATA, path))
        ? read<KnowledgeArtifact>(path)
        : { concepts: [] };
      lines.push('', `CONCEPTS ${country.code}`);
      const categoryOf = new Map(
        catalog.datasets.flatMap((d) => d.indicators.map((i) => [`${d.id}/${i.id}`, d.category])),
      );
      lines.push(
        ...concepts.map((c) => {
          const topic = topicIcon(c.id);
          const category = categoryOf.get(c.lead[0] ?? c.indicators[0]);
          return `${c.id}: ${topic ?? `${categoryIcon(category)} [category]`}`;
        }),
      );
    }
    console.log(lines.join('\n'));
  });
});
