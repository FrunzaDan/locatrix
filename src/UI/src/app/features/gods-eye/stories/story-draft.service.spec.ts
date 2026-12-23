import { TestBed } from '@angular/core/testing';
import { SAVED_VIEWS_STORAGE } from '../../../core/stores/saved-views.service';
import { STORY_CAPTION_MAX, STORY_VIEWS_MAX } from './story-code';
import { STORY_DRAFT_KEY, StoryDraft } from './story-draft.service';

function open(stored: string | null = null, refuse = false) {
  const data = new Map<string, string>(stored ? [[STORY_DRAFT_KEY, stored]] : []);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SAVED_VIEWS_STORAGE,
        useValue: {
          getItem: (key: string) => data.get(key) ?? null,
          setItem: (key: string, value: string) => {
            if (refuse) {
              throw new DOMException('full', 'QuotaExceededError');
            }
            data.set(key, value);
          },
        },
      },
    ],
  });
  return { draft: TestBed.inject(StoryDraft), data };
}

const layers = (d: StoryDraft) => d.views().map((v) => v.query['layer']);

describe('StoryDraft', () => {
  it('adds, captions, moves and removes views, and is there again after a reload', () => {
    const { draft, data } = open();
    const a = draft.add({ layer: 'a/1', scene: 'x' })!;
    const b = draft.add({ layer: 'b/1' })!;
    draft.setCaption(a.id, 'First, with a trailing space ');
    draft.move(b.id, -1);
    expect(layers(draft)).toEqual(['b/1', 'a/1']);
    draft.move(b.id, -1);
    expect(layers(draft)).toEqual(['b/1', 'a/1']);
    expect(draft.views()[1].caption).toBe('First, with a trailing space ');

    const again = open(data.get(STORY_DRAFT_KEY)).draft;
    expect(again.views().map(({ query, caption }) => ({ query, caption }))).toEqual([
      { query: { layer: 'b/1' }, caption: '' },
      { query: { layer: 'a/1' }, caption: 'First, with a trailing space ' },
    ]);
    again.remove(again.views()[0].id);
    expect(layers(again)).toEqual(['a/1']);
  });

  it('stops at the most views and the longest caption', () => {
    const { draft } = open();
    for (let i = 0; i < STORY_VIEWS_MAX; i++) {
      expect(draft.add({ layer: `a/${i}` })).not.toBeNull();
    }
    expect(draft.full()).toBe(true);
    expect(draft.add({ layer: 'a/x' })).toBeNull();
    draft.setCaption(draft.views()[0].id, 'x'.repeat(1000));
    expect(draft.views()[0].caption.length).toBe(STORY_CAPTION_MAX);
  });

  it('works without a storage that takes it, and ignores a damaged or other draft', () => {
    const { draft } = open(null, true);
    draft.add({ layer: 'a/1' });
    expect(layers(draft)).toEqual(['a/1']);
    for (const stored of [
      '{',
      '[]',
      '{"version":2,"views":[{"query":{},"caption":""}]}',
      '{"version":1,"views":[null,{"query":"x","caption":""},{"query":{}}]}',
    ]) {
      expect(open(stored).draft.views()).toEqual([]);
    }
  });
});
