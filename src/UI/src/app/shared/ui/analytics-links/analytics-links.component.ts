import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { IconName } from '../../../core/config/icons.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { IndicatorRef } from '../../../interfaces/catalog';
import {
  AnalyticsQuestion,
  inStandouts,
  QuestionLevel,
  questionsFor,
} from '../../analytics/analytics-questions';
import { MIN_STANDOUT_PLACES, standoutsLink } from '../../analytics/standouts';
import { PlaceNames } from '../../geography/place-names';
import { AppLink, clustersLink, gapsLink, groupsLink, relationsLink } from '../../url/app-links';
import { IconComponent } from '../icon/icon.component';

interface QuestionRow {
  readonly question: AnalyticsQuestion;
  readonly icon: IconName;
  readonly text: string;
  readonly link: AppLink;
}

let nextId = 0;

/** The tabs' own icons. */
const ICONS: Record<AnalyticsQuestion, IconName> = {
  relations: 'account_tree',
  groups: 'category',
  gaps: 'leaderboard',
  clusters: 'hub',
  standouts: 'crisis_alert',
};

/**
 * "Find out more in Analytics" (ADR-0125): what the Analytics tabs can answer about the figure on screen, each a link
 * that keeps the figure, the level and, where the tab has one, the period and the place. A link is there only when its
 * tab can show the figure ({@link questionsFor}); with none, nothing is drawn. The question about a place needs one,
 * and only then is the level's stand-outs file read, for the controls the build fitted on.
 *
 * Exception to "shared components inject no services" (like `lx-connected-data`): the pages have only a reference to a
 * figure in hand.
 */
@Component({
  selector: 'lx-analytics-links',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  templateUrl: './analytics-links.component.html',
  styleUrl: './analytics-links.component.scss',
})
export class AnalyticsLinksComponent {
  readonly indicator = input.required<IndicatorRef>();
  readonly level = input.required<string | null | undefined>();
  /** How many places of the level have a value of the figure; unknown: no links, as nothing says a tab can show it. */
  readonly values = input.required<number | null | undefined>();
  readonly period = input<string | null | undefined>(null);
  readonly place = input<string | null | undefined>(null);
  /** A link was followed: a dialog closes itself. */
  readonly followed = output<void>();

  protected readonly headingId = `lx-analytics-links-${nextId++}`;

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly dataSource = inject(LocatrixDataSource);

  private readonly option = computed(() => this.catalog.indicatorOption(this.indicator()));
  /** The place, when it is one of the level's. */
  private readonly placeId = computed(() => {
    const id = this.place();
    return id && this.geography.entity(id)?.level === this.level() ? id : null;
  });

  /** A file that fails to load only leaves the question about the place out. */
  private readonly standouts = rxResource({
    params: () => {
      const o = this.option();
      const place = this.placeId();
      return o && place && inStandouts(o) && (this.values() ?? 0) >= MIN_STANDOUT_PLACES
        ? this.geography.entity(place)?.level
        : undefined;
    },
    stream: ({ params }) => this.dataSource.standouts(this.geography.countryCode, params),
  });

  protected readonly rows = computed<readonly QuestionRow[]>(() => {
    const option = this.option();
    const level = this.level();
    if (!option || !level) {
      return [];
    }
    const at: QuestionLevel = {
      values: this.values() ?? 0,
      drawn: this.catalog.boundaryLevels().some((l) => l === level),
      controls: (this.placeId() && valueOf(this.standouts)?.controls) || [],
    };
    return questionsFor(option, at).map((question) => ({
      question,
      icon: ICONS[question],
      text: this.text(question),
      link: this.link(question, level),
    }));
  });

  private link(question: AnalyticsQuestion, level: string): AppLink {
    const ref = this.indicator();
    const view = { level, period: this.period() };
    switch (question) {
      case 'relations':
        return relationsLink(ref, level);
      case 'groups':
        return groupsLink(ref, view);
      case 'gaps':
        return gapsLink(ref, view);
      case 'clusters':
        return clustersLink(ref, view);
      case 'standouts':
        return standoutsLink(ref, level, this.period(), null, this.placeId());
    }
  }

  /** The tab's name, then what it answers in plain words. */
  private text(question: AnalyticsQuestion): string {
    switch (question) {
      case 'relations':
        return $localize`:Link from a figure to the Analytics tab Relations, on that figure@@analyticsTabs.questions.relations:Relations: what goes with it?`;
      case 'groups':
        return $localize`:Link from a figure to the Analytics tab Groups, on that figure@@analyticsTabs.questions.groups:Groups: does it differ by size or region?`;
      case 'gaps':
        return $localize`:Link from a figure to the Analytics tab Gaps, on that figure@@analyticsTabs.questions.gaps:Gaps: how far apart are places?`;
      case 'clusters':
        return $localize`:Link from a figure to the Analytics tab Clusters, on that figure@@analyticsTabs.questions.clusters:Clusters: are neighbours alike?`;
      case 'standouts': {
        const place = this.placeNames.name(this.placeId() ?? '');
        return $localize`:Link from a place's figure to the Analytics tab Stand-outs, on that figure and place@@analyticsTabs.questions.standouts:Stand-outs: how unusual is the value in ${place}:place:?`;
      }
    }
  }
}
