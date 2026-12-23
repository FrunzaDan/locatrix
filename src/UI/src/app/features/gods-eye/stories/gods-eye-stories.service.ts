import { computed, inject, Injectable, linkedSignal, resource, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { formerIds, NO_FORMER_IDS, rewriteQuery } from '../../../core/ids/former-ids';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { GodsEyeFollow } from '../follow/gods-eye-follow.service';
import { GodsEyeBoundaries } from '../gods-eye-boundaries.service';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeLinkNotices } from '../gods-eye-link-notices.service';
import { GodsEyeLink } from '../gods-eye-link.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyeSceneState } from '../gods-eye-scene-state.service';
import { GodsEyePins } from '../pins/gods-eye-pins.service';
import {
  decodeStory,
  encodeStory,
  parseStoryFragment,
  storyFragment,
  StoryProblem,
  StoryView,
} from './story-code';

/**
 * The story open on God's Eye (ADR-0112): it is the address's fragment, so Back, a reload and "Copy link" keep it, and
 * the page's own writes must preserve the fragment. A step goes to its view through the link, as a link from outside
 * would, so the page's own parsers judge every part of it and the link notices name what they refuse. A preview of the
 * reader's draft opens the same way.
 */
@Injectable()
export class GodsEyeStories {
  private readonly catalog = inject(CatalogStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly link = inject(GodsEyeLink);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly camera = inject(GodsEyeCamera);
  private readonly panels = inject(GodsEyePanels);
  private readonly follow = inject(GodsEyeFollow);
  private readonly pins = inject(GodsEyePins);
  private readonly scenes = inject(GodsEyeSceneState);
  private readonly notices = inject(GodsEyeLinkNotices);

  private readonly fragment = toSignal(this.route.fragment, {
    initialValue: this.route.snapshot.fragment,
  });
  private readonly asked = computed(() => parseStoryFragment(this.fragment()));
  private readonly code = computed(() => this.asked()?.code);
  private readonly decoded = resource({
    params: () => this.code(),
    loader: ({ params }) => decodeStory(params),
  });

  /** The views of the open story; empty without one. */
  readonly views = computed<readonly StoryView[]>(() => valueOf(this.decoded)?.views ?? []);
  /** The step shown, from 0: at once when a button is pressed, then the address's. */
  readonly index = linkedSignal(() =>
    Math.min((this.asked()?.step ?? 1) - 1, Math.max(this.views().length - 1, 0)),
  );
  readonly view = computed<StoryView | null>(() => this.views()[this.index()] ?? null);

  /** The opening link names a story and no view: its step is shown as if chosen. */
  private bare = Object.keys(this.route.snapshot.queryParams).length === 0;
  /** The code whose problems have been said. */
  private judged: string | null = null;
  /** The address before a preview: leaving the preview goes back to it. Null for a story opened from a link. */
  private before: { readonly query: Params; readonly fragment: string | null } | null = null;

  /** Says what the link's story has wrong, once, and shows the step of a link without a view (run in an effect). */
  followLink(): void {
    const code = this.code();
    const story = valueOf(this.decoded);
    if (!code) {
      this.judged = null;
      this.before = null;
      return;
    }
    if (!story || this.judged === code) {
      return;
    }
    this.judged = code;
    const bare = this.bare;
    this.bare = false;
    untracked(async () => {
      if (story.views.length === 0) {
        await this.leave();
      } else if (bare) {
        await this.go(this.index());
      }
      this.say(story.problems.map(problemText));
    });
  }

  /** Shows the draft as its readers will see it, from one of its views. */
  async preview(views: readonly StoryView[], index: number): Promise<void> {
    const code = await encodeStory(views);
    this.before ??= { query: this.route.snapshot.queryParams, fragment: this.fragment() ?? null };
    this.judged = code;
    await this.show(views[index], storyFragment(code, index + 1));
  }

  /** Goes to a step; to the one shown again: back to it after the reader moved the map. */
  async go(index: number): Promise<void> {
    const view = this.views()[index];
    const code = this.code();
    if (view && code) {
      this.index.set(index);
      await this.show(view, storyFragment(code, index + 1));
    }
  }

  /** Leaves the story: the map stays as it is, or after a preview goes back to how it was. */
  async leave(): Promise<void> {
    const before = this.before;
    this.before = null;
    if (before) {
      await this.travel(before.query, before.fragment);
      return;
    }
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'preserve',
      replaceUrl: false,
    });
  }

  private show(view: StoryView, fragment: string): Promise<void> {
    // Ids renamed since the story was made (ADR-0063): a step is no route change, so the guard does not see it.
    const catalog = this.catalog.catalog();
    const query = { ...view.query };
    const renamed = rewriteQuery(query, catalog ? formerIds(catalog) : NO_FORMER_IDS);
    return this.travel({ ...query, ...renamed }, fragment);
  }

  /** The whole page to a query, as a link from outside, and the camera with it; the watch list stays the reader's. */
  private async travel(query: Params, fragment: string | null): Promise<void> {
    this.follow.stop();
    this.link.writes.forget();
    this.boundaries.heldLevel.set(null);
    const navigation = this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...query, ...this.pins.params() },
      ...(fragment ? { fragment } : {}),
      replaceUrl: false,
    });
    // As for a scene: the page writes no link of its own until this one lands.
    this.scenes.sceneNavigation.set(navigation);
    this.camera.showLinked(query);
    try {
      await navigation;
    } finally {
      if (this.scenes.sceneNavigation() === navigation) {
        this.notices.judgeAgain();
        this.scenes.sceneNavigation.set(null);
      }
    }
  }

  private say(texts: readonly string[]): void {
    if (texts.length > 0) {
      this.notices.linkNotices.update((said) => [...said, ...texts]);
      this.panels.panelOpen.set(true);
    }
  }
}

/** What a story's link has wrong, in words. */
export function problemText(problem: StoryProblem): string {
  switch (problem.kind) {
    case 'unreadable':
      return $localize`:Link notice; the story in the link is damaged or not a story@@stories.link.unreadable:The story in this link cannot be read. The link may have been cut short; ask for it again.`;
    case 'unsupported':
      return $localize`:Link notice; the browser is too old to unpack the story in the link@@stories.link.unsupported:This browser is too old to read the story in this link; showing its first view only.`;
    case 'views': {
      const count = formatNumber(problem.count);
      switch (pluralCategory(problem.count)) {
        case 'one':
          return $localize`:Link notice; one view of the story in the link was left out@@stories.link.viewsOne:${count}:count: view of the story cannot be read or is one too many; left out.`;
        case 'few':
          return $localize`:Link notice; some views of the story in the link were left out (Romanian few form, 2 to 19)@@stories.link.viewsFew:${count}:count: views of the story cannot be read or are too many; left out.`;
        default:
          return $localize`:Link notice; some views of the story in the link were left out@@stories.link.views:${count}:count: views of the story cannot be read or are too many; left out.`;
      }
    }
    case 'params': {
      const names = problem.names.join(', ');
      return $localize`:Link notice; the story in the link has settings God's Eye does not have; names lists them@@stories.link.params:The story has settings this map does not know (${names}:names:); left out.`;
    }
  }
}
