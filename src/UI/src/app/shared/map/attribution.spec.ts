import { Licence, SourceInfo } from '../../interfaces/catalog';
import {
  escapeHtml,
  licensedAttribution,
  licensingSources,
  mapAttribution,
  NEW_TAB_NOTE,
  newTabLink,
} from './attribution';
import { testDataset } from '../../testing/fake-data-source';

const odbl: Licence = {
  id: 'ODbL-1.0',
  name: 'Open Database License 1.0',
  url: 'https://opendatacommons.org/licenses/odbl/1-0/',
  commercialUse: 'allowed',
};
const osm: SourceInfo = {
  id: 'osm',
  name: 'OpenStreetMap',
  publisher: 'OpenStreetMap contributors',
  url: 'https://www.openstreetmap.org/copyright',
  licence: odbl,
  attribution: '© OpenStreetMap contributors',
};
const ins: SourceInfo = {
  ...osm,
  id: 'ins',
  url: 'https://insse.ro',
  attribution: 'Source: INS <TEMPO> & co',
  licence: { ...odbl, id: 'ins', name: 'INS' },
};

describe('licensed attribution', () => {
  it('links each source and the licence, each saying it opens a new tab', () => {
    expect(licensedAttribution(odbl, [osm])).toBe(
      newTabLink('https://www.openstreetmap.org/copyright', '© OpenStreetMap contributors') +
        ' · ' +
        newTabLink('https://opendatacommons.org/licenses/odbl/1-0/', 'Open Database License 1.0'),
    );
  });

  it('writes a new-tab link with its icon and the words for screen readers', () => {
    expect(newTabLink('https://example.org/?a=1&b=2', 'A & B')).toBe(
      '<a href="https://example.org/?a=1&amp;b=2" target="_blank" rel="noopener">A &amp; B' +
        '<span class="lx-new-tab-icon" aria-hidden="true"></span>' +
        '<span class="lx-visually-hidden"> (opens in a new tab)</span></a>',
    );
    expect(NEW_TAB_NOTE).toBe('(opens in a new tab)');
  });

  it('escapes text, so a source cannot inject markup', () => {
    expect(escapeHtml('Source: INS <TEMPO> & "co"')).toBe(
      'Source: INS &lt;TEMPO&gt; &amp; &quot;co&quot;',
    );
    expect(licensedAttribution(odbl, [ins])).toContain('Source: INS &lt;TEMPO&gt; &amp; co');
  });

  it('names the sources that impose the licence, or all when none does', () => {
    expect(licensingSources(odbl, [ins, osm])).toEqual([osm]);
    expect(licensingSources(odbl, [ins])).toEqual([ins]);
  });
});

describe('map attribution', () => {
  const sourcesOf = (ids: readonly string[]) => [osm, ins].filter((s) => ids.includes(s.id));

  it('keeps the base alone for datasets without their own licence', () => {
    expect(mapAttribution('Boundaries: X', [testDataset(), null], sourcesOf)).toBe('Boundaries: X');
  });

  it('adds a licensed dataset once, linked', () => {
    const licensed = testDataset({ sourceIds: ['osm', 'ins'], licence: odbl });
    const text = mapAttribution('Boundaries: X', [licensed, licensed], sourcesOf);
    expect(
      text.startsWith('Boundaries: X · <a href="https://www.openstreetmap.org/copyright"'),
    ).toBe(true);
    expect(text.match(/OpenStreetMap contributors/g)).toHaveLength(1);
    expect(text).not.toContain('INS');
  });
});
