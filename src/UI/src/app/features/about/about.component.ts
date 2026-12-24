import { Clipboard } from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { IndicatorDirection } from '../../interfaces/catalog';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { sourceAnchor } from '../../shared/url/app-links';
import { embedSnippet } from '../../shared/url/embed';
import { PERCENT_CHANGE_FORMULA } from '../../shared/analytics/computed-values';
import { formatDate, formatNumber } from '../../core/i18n/format';
import { LICENCE_KIND_ICONS, LicenceKind, licenceKind } from './licence-kind';
import { navIcon } from '../../core/config/nav-items.constants';
import { valueOf } from '../../core/stores/resource-value';
import {
  collectFlags,
  computedIndicators,
  derivedLevelCounts,
  directedIndicators,
  FlagSummary,
  ownLicences,
  privacyNotes,
  sourceUses,
  statusCounts,
} from './methodology';
import {
  ABOVE_SAME,
  aboveArm,
  BELOW_YELLOWS,
  NO_DATA,
  RATING,
  RATING_NEUTRAL,
  themedColor,
} from '../../core/theme/palette';
import { COLOR_THEME } from '../../core/theme/theme.service';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { DataDisclaimerComponent } from '../../shared/ui/data-disclaimer/data-disclaimer.component';
import { NewTabLinkComponent } from '../../shared/ui/new-tab-link/new-tab-link.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { StatusTagComponent } from '../../shared/ui/status-tag/status-tag.component';
import { SourceLogoComponent } from '../../shared/ui/source-logo/source-logo.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { ScrollHintDirective } from '../../shared/ui/scroll-hint/scroll-hint.directive';
import { OnThisPageComponent } from '../../shared/ui/on-this-page/on-this-page.component';

/**
 * Words that mark a provenance note about values withheld for privacy, in the catalog's source language (English):
 * a note without a translation stays English in every build. The build's own words come from `LOCAL_PRIVACY_TERMS`.
 */
const SOURCE_PRIVACY_TERMS = ['privacy', 'confidential', 'withheld', 'suppressed'];

/** The same words in the build's language, as the catalog's translated notes use them. */
const LOCAL_PRIVACY_TERMS = $localize`:Words, separated by a vertical bar, that the catalog's notes use when values are withheld for privacy or confidentiality; translate each as the translated notes say it (lower case, stems are fine)@@about.page.privacyTerms:privacy|confidential|withheld|suppressed`;

/**
 * About and methodology (roadmap D9): what the app is, how values are made, colours, flags, privacy, directions,
 * sources and licences. Everything listed comes from the catalog (`features/about/methodology.ts`); the page names no country,
 * source or level itself.
 */
@Component({
  selector: 'lx-about-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OnThisPageComponent,
    ScrollHintDirective,
    RouterLink,
    MatButton,
    IconComponent,
    DataDisclaimerComponent,
    NewTabLinkComponent,
    PageHeaderComponent,
    StatusTagComponent,
    ViewStateComponent,
    SourceLogoComponent,
  ],
  templateUrl: './about.component.html',
  styleUrl: './about.component.scss',
})
export class AboutComponent {
  protected readonly catalog = inject(CatalogStore);
  /** The theme drawn (D12): the swatches show the colours the map draws. */
  private readonly theme = inject(COLOR_THEME);
  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }
  protected readonly appName = inject(APP_CONFIG).appName;

  protected readonly title = $localize`:Title of the about and methodology page; APP is the app's name@@about.page.title:About ${this.appName}:app:`;
  protected readonly number = formatNumber;
  protected readonly percentChangeFormula = PERCENT_CHANGE_FORMULA;

  private readonly clipboard = inject(Clipboard);
  /** The `<iframe>` that frames the embedded map, from this page's origin and base href (no fixed host). */
  protected readonly embedCode = embedSnippet(
    inject(DOCUMENT).baseURI,
    '',
    $localize`:Accessible name of the frame that holds an embedded map; APP is the app's name@@embed.about.frameTitle:Map from ${this.appName}:app:`,
  );
  protected readonly embedCopied = signal('');

  protected copyEmbed(): void {
    this.embedCopied.set(
      this.clipboard.copy(this.embedCode)
        ? $localize`:Said after the embed code was copied@@embed.about.copied:Code copied.`
        : $localize`:Said when the browser refused to copy the embed code@@embed.about.notCopied:The code could not be copied. Select it and copy it by hand.`,
    );
  }

  protected readonly headerIcon = navIcon('/about');
  protected readonly kindIcons = LICENCE_KIND_ICONS;
  protected readonly licenceKind = licenceKind;
  /** How many sources fall in each licence kind, from the catalog's licence fields (kinds with none are left out). */
  protected readonly kindCounts = computed(() => {
    const counts = new Map<LicenceKind, number>();
    for (const s of this.catalog.catalog()?.sources ?? []) {
      const k = licenceKind(s.licence);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return (['open', 'share-alike', 'restricted', 'not-stated'] as const)
      .filter((k) => counts.has(k))
      .map((k) => ({ kind: k, count: counts.get(k) ?? 0 }));
  });

  protected readonly countryName = computed(() => this.catalog.country()?.name ?? '');
  protected readonly builtAt = computed(() => formatDate(this.catalog.catalog()?.generatedAt));
  protected readonly sources = computed(() =>
    sourceUses(
      this.catalog.catalog()?.sources ?? [],
      this.catalog.datasets(),
      this.catalog.overlays(),
    ),
  );
  /** Which datasets (linked) and map layers use each source, by source id (the Sources list's "Used by"). */
  protected readonly usedBy = computed(() => {
    const datasets = this.catalog.datasets();
    const overlays = this.catalog.overlays();
    return new Map(
      (this.catalog.catalog()?.sources ?? []).map((s) => [
        s.id,
        {
          datasets: datasets
            .filter((d) => d.sourceIds.includes(s.id))
            .map((d) => ({ id: d.id, title: d.title })),
          overlays: overlays.filter((o) => o.sourceIds.includes(s.id)).map((o) => o.title),
        },
      ]),
    );
  });
  protected readonly anchor = sourceAnchor;
  protected readonly statuses = computed(() =>
    statusCounts([...this.catalog.datasets(), ...this.catalog.overlays()]),
  );
  protected readonly derivedLevels = computed(() =>
    derivedLevelCounts(
      this.catalog.datasets(),
      (this.catalog.country()?.levels ?? []).map((l) => l.id),
    ),
  );
  protected readonly formulas = computed(() => computedIndicators(this.catalog.datasets()));
  protected readonly formulaCount = computed(() => countOf(this.formulas()));
  protected readonly flags = computed(() => collectFlags(this.catalog.datasets()));
  constructor() {
    // The privacy section quotes the notes, which are in the catalog's details (ADR-0044).
    this.catalog.loadDetails();
  }

  /** Undefined until the catalog's details, which hold the notes (ADR-0044), are loaded. */
  protected readonly privacy = computed(() => {
    const details = valueOf(this.catalog.detailsResource);
    return details
      ? privacyNotes(this.catalog.datasets(), this.catalog.overlays(), details, [
          ...SOURCE_PRIVACY_TERMS,
          ...LOCAL_PRIVACY_TERMS.split('|'),
        ])
      : undefined;
  });
  protected readonly directed = computed(() => directedIndicators(this.catalog.datasets()));
  protected readonly directedCount = computed(() => countOf(this.directed()));
  protected readonly licences = computed(() =>
    ownLicences(this.catalog.datasets(), this.catalog.overlays()),
  );

  /** The rating scale, worst first (dark red → yellow → dark green). */
  protected readonly ratingScale: readonly string[] = RATING;
  protected readonly neutralIndex = RATING_NEUTRAL;
  /** Without a direction: the deepest yellow (lowest) first, the pale "same", then the greens up to the darkest. */
  protected readonly aboveScale: readonly string[] = [
    ...[...BELOW_YELLOWS].reverse(),
    ABOVE_SAME,
    ...aboveArm('higher', RATING_NEUTRAL),
  ];
  protected readonly noData = NO_DATA;

  protected directionText(direction: IndicatorDirection): string {
    return direction === 'higher-is-better'
      ? $localize`:An indicator whose higher values are better@@about.page.higherIsBetter:Higher is better`
      : $localize`:An indicator whose lower values are better@@about.page.lowerIsBetter:Lower is better`;
  }

  protected flagKind(flag: FlagSummary): string {
    if (flag.coverageGap) {
      return $localize`:Kind of flag - a value recorded where the source's coverage is incomplete (ADR-0027)@@about.page.kindCoverageGap:Coverage gap`;
    }
    if (flag.smallGroup) {
      return $localize`:Kind of flag - a share or rate of too few people or firms to be ranked (ADR-0103)@@smallGroups.about.kind:Small group`;
    }
    if (flag.seriesBreak) {
      return $localize`:Kind of flag - values before and after it are not fully comparable@@about.page.kindSeriesBreak:Break in series`;
    }
    return $localize`:Kind of flag - a status the source gives a value (estimated, provisional…)@@about.page.kindStatus:Status`;
  }

  protected flagLabel(flag: FlagSummary): string {
    return flag.labels.length > 0
      ? flag.labels.join('; ')
      : $localize`:Meaning of a flag code the source did not describe@@about.page.flagUndescribed:not described by the source`;
  }
}

function countOf(groups: readonly { readonly indicators: readonly unknown[] }[]): number {
  return groups.reduce((n, g) => n + g.indicators.length, 0);
}
