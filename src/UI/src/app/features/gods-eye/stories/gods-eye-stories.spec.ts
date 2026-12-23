import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { openGodsEye } from '../../../testing/gods-eye-page';
import { GodsEyeLinkNotices } from '../gods-eye-link-notices.service';
import { GodsEyePins } from '../pins/gods-eye-pins.service';
import { GodsEyeStories } from './gods-eye-stories.service';
import { encodeStory, storyFragment, StoryView } from './story-code';
import { StoryDraft } from './story-draft.service';

const VIEWS: StoryView[] = [
  {
    query: { layer: 'xx-population/population', period: '2024', view: '20,45,7' },
    caption: 'Where people live',
  },
  { query: { layer: 'none', place: 'XX2', view: '21,45.5,8' }, caption: '<i>South</i>' },
  { query: { layer: 'xx-gone/x', view: '22,46,6' }, caption: '' },
];

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function openStory(query = '?layer=xx-population/population&period=2024&view=20,45,7') {
  const code = await encodeStory(VIEWS);
  const page = await openGodsEye(`/gods-eye${query}#${storyFragment(code, 1)}`);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await page.stable();
      await new Promise((r) => setTimeout(r));
    }
    await page.stable();
  };
  await settle();
  const banner = () => page.el.querySelector('[data-testid="story-banner"]');
  return {
    ...page,
    settle,
    banner,
    address: () => page.router.parseUrl(page.router.url),
    press: async (id: string) => {
      page.el.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!.click();
      await settle();
    },
    notices: () => page.state(GodsEyeLinkNotices).linkNotices(),
  };
}

describe('a story open on God’s Eye (ADR-0112)', () => {
  it('shows the first view, the caption as plain quoted text, and whose words it is', async () => {
    const page = await openStory();
    expect(text(page.banner())).toContain('Story, view 1 of 3');
    expect(text(page.banner()?.querySelector('q'))).toBe('Where people live');
    expect(text(page.banner())).toContain('not Clar');
    // The page wrote its own link meanwhile, and kept the story in it.
    expect(page.address().fragment).toContain('story=');
    expect(page.notices()).toEqual([]);
  });

  it('goes on and back through the link, and keeps the reader’s watch list and draft', async () => {
    const page = await openStory();
    page.state(GodsEyePins).toggle({ kind: 'place', id: 'XX1' });
    const draft = TestBed.inject(StoryDraft);
    const before = draft.views();
    await page.press('story-next');
    expect(text(page.banner())).toContain('view 2 of 3');
    expect(page.banner()?.querySelector('i')).toBeNull();
    expect(text(page.banner()?.querySelector('q'))).toBe('<i>South</i>');
    expect(page.address().queryParams).toEqual(
      expect.objectContaining({ layer: 'none', place: 'XX2', pins: 'p:XX1' }),
    );
    expect(page.address().fragment).toMatch(/&step=2$/);
    await page.press('story-back');
    expect(page.address().queryParams['layer']).toBe('xx-population/population');
    expect(draft.views()).toBe(before);

    // The harness does not listen to the browser's Back by itself; the app's router does.
    page.router.setUpLocationChangeListener();
    await page.press('story-next');
    TestBed.inject(Location).back();
    await page.settle();
    expect(text(page.banner())).toContain('view 1 of 3');
  });

  it('judges each step as a link: what the map does not know is said', async () => {
    const page = await openStory();
    await page.press('story-next');
    await page.press('story-next');
    expect(page.notices().join(' ')).toContain('xx-gone/x');
    const next = page.el.querySelector('[data-testid="story-next"]')!;
    expect(next.getAttribute('aria-disabled')).toBe('true');
    await page.press('story-back');
    expect(page.notices()).toEqual([]);
  });

  it('opens on its step without a query, and leaves the map as it is', async () => {
    const page = await openStory('');
    expect(page.address().queryParams['layer']).toBe('xx-population/population');
    await page.press('story-leave');
    expect(page.banner()).toBeNull();
    expect(page.address().fragment).toBeNull();
    expect(page.address().queryParams['layer']).toBe('xx-population/population');
  });

  it('says that a damaged story cannot be read', async () => {
    const page = await openGodsEye('/gods-eye?layer=none#story=1broken');
    for (let i = 0; i < 4; i++) {
      await page.stable();
      await new Promise((r) => setTimeout(r));
    }
    expect(page.state(GodsEyeLinkNotices).linkNotices().join(' ')).toContain('cannot be read');
    expect(page.router.parseUrl(page.router.url).fragment).toBeNull();
  });

  it('previews a draft, and goes back to the map before it', async () => {
    const page = await openGodsEye('/gods-eye?layer=none&view=20,45,7');
    const stories = page.state(GodsEyeStories);
    await stories.preview(VIEWS, 1);
    for (let i = 0; i < 4; i++) {
      await page.stable();
      await new Promise((r) => setTimeout(r));
    }
    expect(stories.index()).toBe(1);
    expect(page.router.parseUrl(page.router.url).queryParams['place']).toBe('XX2');
    await stories.leave();
    await page.stable();
    const url = page.router.parseUrl(page.router.url);
    expect(url.fragment).toBeNull();
    expect(url.queryParams).toEqual(expect.objectContaining({ layer: 'none', view: '20,45,7' }));
    expect(url.queryParams['place']).toBeUndefined();
  });
});
