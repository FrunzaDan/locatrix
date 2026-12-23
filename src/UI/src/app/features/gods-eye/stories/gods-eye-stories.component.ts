import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  resource,
  signal,
} from '@angular/core';
import { Clipboard } from '@angular/cdk/clipboard';
import { Location } from '@angular/common';
import { MatButton, MatIconButton } from '@angular/material/button';
import { ActivatedRoute, Router } from '@angular/router';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { parseIndicatorKey } from '../../../interfaces/catalog';
import { PlaceNames } from '../../../shared/geography/place-names';
import { LINK_COPIED } from '../../../shared/ui/copy-link/copy-link.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { GodsEyeStories } from './gods-eye-stories.service';
import {
  encodeStory,
  STORY_CAPTION_MAX,
  STORY_LINK_MAX,
  STORY_VIEWS_MAX,
  storyFragment,
  StoryQuery,
} from './story-code';
import { DraftView, StoryDraft } from './story-draft.service';

/**
 * "Your story" in God's Eye's layer panel (ADR-0112): adds the map as it is now, a caption for each view, their order, a
 * preview as readers will see it, and one link holding it all. The draft stays in this browser; the link is the only
 * copy a reader gets.
 */
@Component({
  selector: 'lx-gods-eye-stories',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, MatIconButton],
  templateUrl: './gods-eye-stories.component.html',
  styleUrl: './gods-eye-stories.component.scss',
})
export class GodsEyeStoriesComponent {
  protected readonly draft = inject(StoryDraft);
  private readonly stories = inject(GodsEyeStories);
  private readonly catalog = inject(CatalogStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);
  private readonly clipboard = inject(Clipboard);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly captionMax = STORY_CAPTION_MAX;
  protected readonly viewsMax = formatNumber(STORY_VIEWS_MAX);

  protected readonly rows = computed(() => {
    const views = this.draft.views();
    return views.map((view, i) => ({
      view,
      n: formatNumber(i + 1),
      shows: this.describe(view.query),
      first: i === 0,
      last: i === views.length - 1,
    }));
  });

  /** The story's link, made as the draft changes, so that a press copies it at once (browsers ask for that). */
  private readonly link = resource({
    params: () => {
      const views = this.draft.views();
      return views.length > 0 ? views : undefined;
    },
    loader: async ({ params }) => {
      // The first view is in the query too, so the page opens on it without waiting for the story.
      const tree = this.router.createUrlTree(['.'], {
        relativeTo: this.route,
        queryParams: params[0].query,
        fragment: storyFragment(await encodeStory(params), 1),
      });
      const path = this.location.prepareExternalUrl(this.router.serializeUrl(tree));
      return new URL(path, this.document.location.origin).href;
    },
  });
  protected readonly tooLong = computed(() => {
    const length = valueOf(this.link)?.length ?? 0;
    return length > STORY_LINK_MAX
      ? $localize`:Under the reader's own story when its link would be too long to share; both are numbers of characters@@stories.draft.tooLong:The link would have ${formatNumber(length)}:length: characters, and the most is ${formatNumber(STORY_LINK_MAX)}:max:. Remove a view or shorten the captions.`
      : null;
  });

  /** What the live region says. */
  protected readonly said = signal('');
  /** The link the browser refused to copy, to be copied by hand. */
  protected readonly manualLink = signal<string | null>(null);

  protected add(): void {
    // The page keeps its whole state in its address, so the address is the view.
    const view = this.draft.add(this.route.snapshot.queryParams);
    if (view) {
      this.manualLink.set(null);
      this.said.set(
        $localize`:Said by a screen reader after the map as it is was added to the reader's story; n is its place in the story@@stories.draft.added:View ${formatNumber(this.draft.views().length)}:n: added.`,
      );
      this.focus(view.id, 'textarea');
    }
  }

  protected setCaption(view: DraftView, event: Event): void {
    this.manualLink.set(null);
    this.draft.setCaption(view.id, (event.target as HTMLTextAreaElement).value);
  }

  /** Moves a view; the button pressed keeps the focus or, where it is now disabled, the other one gets it. */
  protected move(view: DraftView, delta: -1 | 1): void {
    this.manualLink.set(null);
    this.draft.move(view.id, delta);
    this.focus(view.id, `[data-move="${delta}"]:not(:disabled)`, `[data-move="${-delta}"]`);
  }

  protected remove(view: DraftView): void {
    const ids = this.draft.views().map((v) => v.id);
    const at = ids.indexOf(view.id);
    const next = ids[at + 1] ?? ids[at - 1];
    this.manualLink.set(null);
    this.draft.remove(view.id);
    this.said.set(
      $localize`:Said by a screen reader after a view was removed from the reader's story; n is the place it had@@stories.draft.removed:View ${formatNumber(at + 1)}:n: removed.`,
    );
    if (next === undefined) {
      this.focusOn(() => this.host.querySelector<HTMLElement>('.add'));
    } else {
      this.focus(next, '[data-remove]');
    }
  }

  protected preview(index: number): void {
    void this.stories.preview(this.draft.views(), index);
  }

  protected readonly canCopy = computed(() => !!valueOf(this.link) && !this.tooLong());

  protected copy(): void {
    const link = valueOf(this.link);
    if (!link || this.tooLong()) {
      return;
    }
    if (this.clipboard.copy(link)) {
      this.manualLink.set(null);
      this.said.set('');
      afterNextRender(() => this.said.set(LINK_COPIED), { injector: this.injector });
      return;
    }
    this.manualLink.set(link);
    this.focusOn(() => {
      const field = this.host.querySelector<HTMLInputElement>('.manual input');
      field?.select();
      return field;
    });
  }

  /** What a view shows, from the catalog, so its author knows it again: "Population, 2024 · Cluj · 2 map layers". */
  private describe(query: StoryQuery): string {
    const option = this.catalog.indicatorOption(parseIndicatorKey(query['layer'] ?? ''));
    const layers = (query['overlays'] ?? '').split(',').filter((o) => o);
    const titles = layers.map(
      (id) => this.catalog.overlays().find((o) => o.id === id)?.title ?? id,
    );
    const parts = [
      option
        ? [option.indicator.name, ...(query['period'] ? [formatPeriod(query['period'])] : [])].join(
            ', ',
          )
        : null,
      query['place'] ? (this.placeNames.known(query['place']) ?? null) : null,
      titles[0] ?? null,
      titles.length > 1 ? `+${formatNumber(titles.length - 1)}` : null,
    ].filter((p): p is string => !!p);
    return parts.length > 0
      ? parts.join(' · ')
      : $localize`:What a view of the reader's story shows, when it has no indicator, place or layer@@stories.draft.plainMap:The map only`;
  }

  protected captionLabel(n: string): string {
    return $localize`:Label of the field for the words shown with a view of the reader's story; n is its place in the story@@stories.draft.caption:Caption of view ${n}:n:`;
  }
  protected showLabel(n: string): string {
    return $localize`:Button that previews the reader's story from one of its views; n is its place in the story@@stories.draft.show:Preview from view ${n}:n:`;
  }
  protected upLabel(n: string): string {
    return $localize`:Button that moves a view of the reader's story up the list; n is its place in the story@@stories.draft.up:Move view ${n}:n: up`;
  }
  protected downLabel(n: string): string {
    return $localize`:Button that moves a view of the reader's story down the list; n is its place in the story@@stories.draft.down:Move view ${n}:n: down`;
  }
  protected removeLabel(n: string): string {
    return $localize`:Button that removes a view from the reader's story; n is its place in the story@@stories.draft.remove:Remove view ${n}:n:`;
  }

  private focus(id: number, ...selectors: readonly string[]): void {
    this.focusOn(() =>
      selectors
        .map((s) => this.host.querySelector<HTMLElement>(`[data-story-view="${id}"] ${s}`))
        .find((el) => el !== null),
    );
  }
  private focusOn(target: () => HTMLElement | null | undefined): void {
    afterNextRender(() => target()?.focus(), { injector: this.injector });
  }
}
