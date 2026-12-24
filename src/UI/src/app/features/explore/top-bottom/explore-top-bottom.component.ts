import { IconComponent } from '../../../shared/ui/icon/icon.component';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { breakYears } from '../../../shared/analytics/series-breaks';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { GeoValueRow } from '../../../shared/ui/geo-value-table/geo-value-table.component';
import { reducedMotion } from '../../../shared/ui/motion';
import { placeLink } from '../../../shared/url/app-links';
import { RankMoves, topBottom, TopBottomBar } from './top-bottom';
import { IndicatorRef } from '../../../interfaces/catalog';
import { PointsAtDirective } from '../../../shared/pointed-place/points-at.directive';

/** How long a bar takes to slide to its new rank or length (`--lx-motion-slow`). */
const MOVE_MS = 420;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * "Top and bottom" in Explore (idea 7, 2026-12-10): the five highest (or best) and five lowest (or worst) ranked places
 * of the map level as bars on one scale, each linking to its place, with how many ranks each moved since the period
 * shown before. Explore's period player steps it through the years: bars slide to their new rank and length (not
 * under reduced motion). Rows, ranks and values are the ranking table's own; nothing is shown for an unranked
 * indicator.
 */
@Component({
  selector: 'lx-explore-top-bottom',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PointsAtDirective, IconComponent, NgTemplateOutlet, RouterLink, PlacePreviewDirective],
  templateUrl: './explore-top-bottom.component.html',
  styleUrl: './explore-top-bottom.component.scss',
})
export class ExploreTopBottomComponent {
  /** The ranking table's rows (the places at the map level). */
  readonly rows = input.required<readonly GeoValueRow[]>();
  /** The indicator shown: a place opens at its value of it. */
  readonly indicator = input<IndicatorRef | null>(null);
  /** The period shown. */
  readonly period = input<string | null>(null);
  /** The ranks moves are counted from (the period shown before); null when there are none to count. */
  readonly moves = input<RankMoves | null>(null);
  /** What rank 1 means. */
  readonly rankOrder = input<'best' | 'highest'>('highest');
  /** Prints a value with its unit. */
  readonly format = input.required<(v: number) => string>();
  /** A value's colour on the map, in the theme on screen. */
  readonly color = input.required<(v: number) => string>();
  /** The places' noun, plural ("Counties"). */
  readonly placesNoun = input('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** The moves shown: none across a break in the series, where a rank before and after is not of the same thing. */
  private readonly since = computed(() => {
    const moves = this.moves();
    return moves && moves.breaks.length === 0 ? moves : null;
  });
  /** Why no moves are shown: the period they would be counted from, and when the method changed. */
  protected readonly broken = computed(() => {
    const moves = this.moves();
    return moves && moves.breaks.length > 0
      ? { since: formatPeriod(moves.period), years: breakYears(moves.breaks) }
      : null;
  });

  protected readonly ends = computed(() => topBottom(this.rows(), this.since()?.ranks ?? null));
  protected readonly sincePeriod = computed(() => {
    const since = this.since();
    return since ? formatPeriod(since.period) : null;
  });
  protected readonly periodText = computed(() => formatPeriod(this.period()));
  protected readonly topHeading = computed(() =>
    this.rankOrder() === 'best'
      ? $localize`:Heading of the list of the best ranked places in Explore's top and bottom chart@@exploreRace.heading.best:Best`
      : $localize`:Heading of the list of the highest ranked places in Explore's top and bottom chart@@exploreRace.heading.highest:Highest`,
  );
  protected readonly bottomHeading = computed(() =>
    this.rankOrder() === 'best'
      ? $localize`:Heading of the list of the worst ranked places in Explore's top and bottom chart@@exploreRace.heading.worst:Worst`
      : $localize`:Heading of the list of the lowest ranked places in Explore's top and bottom chart@@exploreRace.heading.lowest:Lowest`,
  );
  protected readonly placeLink = (id: string) => placeLink(id, this.indicator());

  /** Where each bar was and how long it was at the last render: the start of its slide. */
  private readonly last = new Map<string, { top: number; share: number }>();

  constructor() {
    // After each new ranking is drawn (not `afterRenderEffect`, which would add to the first download).
    effect(() => {
      this.ends();
      untracked(() => afterNextRender(() => this.slide(), { injector: this.injector }));
    });
  }

  protected formatRank(rank: number): string {
    return formatNumber(rank);
  }

  protected moveText(bar: TopBottomBar): string {
    const since = this.sincePeriod() ?? '';
    const n = Math.abs(bar.move ?? 0);
    if (!bar.move) {
      return $localize`:A place's rank did not change since the period shown before; the placeholder is a period@@exploreRace.move.same:Same rank as in ${since}:period:`;
    }
    return bar.move > 0
      ? $localize`:A place moved up some ranks since the period shown before; placeholders are a number and a period@@exploreRace.move.up:Up ${formatNumber(n)}:count: since ${since}:period:`
      : $localize`:A place moved down some ranks since the period shown before; placeholders are a number and a period@@exploreRace.move.down:Down ${formatNumber(n)}:count: since ${since}:period:`;
  }

  /**
   * Slides each bar from where it was to where it is now (FLIP): the list is in rank order, so a bar that changed rank
   * was moved in the page and would jump; it is drawn back at its old place and length, then eased to the new ones.
   */
  private slide(): void {
    const items = this.host.nativeElement.querySelectorAll<HTMLElement>('li[data-bar]');
    const animate = !reducedMotion();
    const seen = new Set<string>();
    for (const li of items) {
      const id = li.dataset['bar'] ?? '';
      const list = li.parentElement?.dataset['list'] ?? '';
      const key = `${list}:${id}`;
      seen.add(key);
      const top = li.offsetTop;
      const share = Number(li.dataset['share'] ?? 0);
      const was = this.last.get(key);
      this.last.set(key, { top, share });
      if (!was || !animate || typeof li.animate !== 'function') {
        continue;
      }
      const dy = was.top - top;
      if (dy !== 0) {
        li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
          duration: MOVE_MS,
          easing: EASE,
        });
      }
      const fill = li.querySelector<HTMLElement>('.fill');
      if (fill && was.share !== share) {
        fill.animate([{ transform: `scaleX(${was.share})` }, { transform: `scaleX(${share})` }], {
          duration: MOVE_MS,
          easing: EASE,
        });
      }
    }
    for (const key of [...this.last.keys()]) {
      if (!seen.has(key)) {
        this.last.delete(key);
      }
    }
  }
}
