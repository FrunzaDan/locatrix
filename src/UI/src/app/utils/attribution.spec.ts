import { Licence, SourceInfo } from '../interfaces/catalog';
import { escapeHtml, licensedAttribution, licensingSources, mapAttribution } from './attribution';
import { testDataset } from '../testing/fake-data-source';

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
  it('links each source and the licence', () => {
    expect(licensedAttribution(odbl, [osm])).toBe(
      '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>' +
        ' · <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">Open Database License 1.0</a>',
    );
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
