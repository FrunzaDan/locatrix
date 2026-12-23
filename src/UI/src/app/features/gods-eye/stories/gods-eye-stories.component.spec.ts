import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { SAVED_VIEWS_STORAGE } from '../../../core/stores/saved-views.service';
import { provideFakeData } from '../../../testing/fake-data-source';
import { GodsEyeStoriesComponent } from './gods-eye-stories.component';
import { GodsEyeStories } from './gods-eye-stories.service';
import { decodeStory, parseStoryFragment, STORY_VIEWS_MAX } from './story-code';

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function render(query: Record<string, string>) {
  const copied: string[] = [];
  let refuse = false;
  const preview = vi.fn();
  TestBed.configureTestingModule({
    imports: [GodsEyeStoriesComponent],
    providers: [
      ...provideFakeData(),
      provideRouter([]),
      { provide: SAVED_VIEWS_STORAGE, useValue: null },
      { provide: GodsEyeStories, useValue: { preview } },
      {
        provide: Clipboard,
        useValue: { copy: (link: string) => !refuse && copied.push(link) > 0 },
      },
    ],
  });
  TestBed.inject(ActivatedRoute).snapshot.queryParams = query;
  const fixture = TestBed.createComponent(GodsEyeStoriesComponent);
  const el = fixture.nativeElement as HTMLElement;
  document.body.appendChild(el);
  const stable = async () => {
    await fixture.whenStable();
    await fixture.whenStable();
  };
  await stable();
  return {
    el,
    copied,
    preview,
    stable,
    refuseCopies: () => (refuse = true),
    press: async (selector: string) => {
      el.querySelector<HTMLButtonElement>(selector)!.click();
      await stable();
    },
    type: async (at: number, caption: string) => {
      const field = el.querySelectorAll('textarea')[at];
      field.value = caption;
      field.dispatchEvent(new Event('input'));
      await stable();
    },
  };
}

describe('GodsEyeStoriesComponent', () => {
  afterEach(() => document.body.replaceChildren());

  it('adds the map as it is, takes a caption and copies one link holding the story', async () => {
    const page = await render({
      layer: 'xx-population/population',
      period: '2024',
      place: 'XX1',
      view: '20,45,7',
      scene: 'curated',
    });
    expect(page.el.querySelector('[data-testid="story-copy"]')).toBeNull();
    await page.press('[data-testid="story-add"]');
    expect(document.activeElement).toBe(page.el.querySelector('textarea'));
    expect(text(page.el.querySelector('.shows'))).toBe('1 Population, 2024 · North');
    await page.type(0, 'Look <b>here</b>');
    await page.press('[data-testid="story-copy"]');
    expect(page.copied.length).toBe(1);
    const link = new URL(page.copied[0]);
    expect(link.origin).toBe(document.location.origin);
    // The page opens on the first view without waiting for the story.
    expect(link.searchParams.get('view')).toBe('20,45,7');
    expect(link.searchParams.has('scene')).toBe(false);
    const story = await decodeStory(parseStoryFragment(link.hash.slice(1))!.code);
    expect(story).toEqual({
      views: [
        {
          query: {
            layer: 'xx-population/population',
            period: '2024',
            place: 'XX1',
            view: '20,45,7',
          },
          caption: 'Look <b>here</b>',
        },
      ],
      problems: [],
    });
    expect(text(page.el.querySelector('.said'))).toBe('Link copied.');
  });

  it('reorders and removes views, keeping the focus, and previews from any of them', async () => {
    const page = await render({ view: '20,45,7' });
    await page.press('[data-testid="story-add"]');
    await page.press('[data-testid="story-add"]');
    await page.type(0, 'one');
    await page.type(1, 'two');
    const captions = () => [...page.el.querySelectorAll('textarea')].map((t) => t.value);
    await page.press('li:last-child [data-move="-1"]');
    expect(captions()).toEqual(['two', 'one']);
    // First now: its "up" is disabled, so "down" has the focus.
    expect(document.activeElement).toBe(page.el.querySelector('li:first-child [data-move="1"]'));
    await page.press('li:last-child [title]');
    expect(page.preview).toHaveBeenCalledWith(expect.anything(), 1);
    await page.press('li:first-child [data-remove]');
    expect(captions()).toEqual(['one']);
    expect(document.activeElement).toBe(page.el.querySelector('[data-remove]'));
    await page.press('[data-remove]');
    expect(document.activeElement).toBe(page.el.querySelector('.add'));
  });

  it('says when the story is full, and shows a link the browser will not copy', async () => {
    const page = await render({ view: '20,45,7' });
    for (let i = 0; i < STORY_VIEWS_MAX + 1; i++) {
      await page.press('[data-testid="story-add"]');
    }
    expect(page.el.querySelectorAll('li').length).toBe(STORY_VIEWS_MAX);
    expect(text(page.el)).toContain('The story has 12 views, the most it can hold.');
    page.refuseCopies();
    await page.press('[data-testid="story-copy"]');
    const field = page.el.querySelector<HTMLInputElement>('.manual input')!;
    expect(field.value).toContain('#story=');
    expect(document.activeElement).toBe(field);
  });

  it('refuses a link that is too long, and says why', async () => {
    // Text that does not compress: a different area in every view.
    const page = await render({});
    const route = TestBed.inject(ActivatedRoute);
    let seed = 1;
    const noise = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed % 100000) / 1000;
    };
    for (let i = 0; i < STORY_VIEWS_MAX; i++) {
      const corners = Array.from({ length: 80 }, () => `${noise()} ${noise()}`);
      route.snapshot.queryParams = { area: `p:${corners.join(';')}` };
      await page.press('[data-testid="story-add"]');
    }
    expect(text(page.el)).toContain('and the most is 8,000.');
    await page.press('[data-testid="story-copy"]');
    expect(page.copied).toEqual([]);
  });
});
