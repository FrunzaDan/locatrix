import {
  cleanCaption,
  decodeStory,
  encodeStory,
  parseStoryFragment,
  STORY_CAPTION_MAX,
  STORY_LINK_MAX,
  STORY_VIEWS_MAX,
  storyFragment,
  storyQuery,
  StoryView,
} from './story-code';

const VIEWS: StoryView[] = [
  { query: { layer: 'xx-population/population', view: '20,45,7' }, caption: 'Oraș și împrejurimi' },
  { query: { overlays: 'xx-stations', place: 'XX1' }, caption: '' },
];

const toCode = (kind: string, bytes: Uint8Array) =>
  kind +
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
/** A code made by hand, as anybody could. */
const plain = (data: unknown) => toCode('0', new TextEncoder().encode(JSON.stringify(data)));

describe('a story as a link (ADR-0112)', () => {
  it('comes back as it was, and shorter than its text', async () => {
    const code = await encodeStory(VIEWS);
    expect(code).toMatch(/^[01][\w-]+$/);
    expect(await decodeStory(code)).toEqual({ views: VIEWS, problems: [] });
    const many = Array.from({ length: STORY_VIEWS_MAX }, () => VIEWS[0]);
    expect((await encodeStory(many)).length).toBeLessThan(JSON.stringify(many).length / 3);
  });

  it('is written and read without the browser’s compression, and a packed one is refused', async () => {
    const packed = await encodeStory(Array.from({ length: 5 }, () => VIEWS[0]));
    expect(packed[0]).toBe('1');
    vi.stubGlobal('CompressionStream', undefined);
    vi.stubGlobal('DecompressionStream', undefined);
    try {
      const code = await encodeStory(VIEWS);
      expect(code[0]).toBe('0');
      expect((await decodeStory(code)).views).toEqual(VIEWS);
      expect(await decodeStory(packed)).toEqual({ views: [], problems: [{ kind: 'unsupported' }] });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps no scene, table or watch list, and nothing that is not text', () => {
    expect(
      storyQuery({
        layer: 'a/b',
        scene: 'curated',
        table: '1',
        pins: 'p:XX1',
        other: 'x',
        view: ['1', '2'],
        area: 'x'.repeat(5000),
      }),
    ).toEqual({ layer: 'a/b' });
  });

  it('refuses what is not a story', async () => {
    const unreadable = { views: [], problems: [{ kind: 'unreadable' }] };
    for (const code of [
      '',
      'abc',
      '0',
      '1AAAA',
      '0!!!!',
      plain({ views: [] }),
      plain([2, []]),
      plain([1, []]),
      plain([1, ['x', null, [[], 'y']]]),
      '0' + 'A'.repeat(STORY_LINK_MAX),
    ]) {
      expect(await decodeStory(code), code.slice(0, 20)).toEqual(unreadable);
    }
  });

  it('stops unpacking a small code that holds a huge text', async () => {
    const stream = new CompressionStream('deflate-raw');
    const writer = stream.writable.getWriter();
    void writer.write(new TextEncoder().encode(`[1,[[{},"${'a'.repeat(2_000_000)}"]]]`));
    void writer.close();
    const bytes = new Uint8Array(await new Response(stream.readable).arrayBuffer());
    const code = toCode('1', bytes);
    expect(code.length).toBeLessThan(STORY_LINK_MAX);
    expect((await decodeStory(code)).problems).toEqual([{ kind: 'unreadable' }]);
  });

  it('leaves out unknown settings and views beyond the limit, and says so', async () => {
    const views = Array.from({ length: STORY_VIEWS_MAX + 2 }, () => [
      { layer: 'a/b', url: 'https://example.org' },
      'x',
    ]);
    const story = await decodeStory(plain([1, views]));
    expect(story.views.length).toBe(STORY_VIEWS_MAX);
    expect(story.views[0].query).toEqual({ layer: 'a/b' });
    expect(story.problems).toEqual([
      { kind: 'views', count: 2 },
      { kind: 'params', names: ['url'] },
    ]);
  });

  it('makes a caption one line of plain text of a limited length', () => {
    expect(cleanCaption('  a\n\tb\u0000 \u202Ec ')).toBe('a b c');
    expect(cleanCaption('x'.repeat(1000)).length).toBe(STORY_CAPTION_MAX);
  });

  it('reads the code and the step from the fragment', () => {
    expect(parseStoryFragment(storyFragment('0abc', 3))).toEqual({ code: '0abc', step: 3 });
    expect(parseStoryFragment('story=0abc&step=-2')).toEqual({ code: '0abc', step: 1 });
    expect(parseStoryFragment('indicator-x')).toBeNull();
    expect(parseStoryFragment(null)).toBeNull();
  });
});
