import { IconComponent } from '../../../shared/ui/icon/icon.component';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { CheckFinding, CheckPlace, CheckSide, CheckTestResult } from '../../../interfaces/checks';
import { GeoLevel } from '../../../interfaces/geography';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { appLanguage, formatLocale } from '../../../core/i18n/locale';
import { valueOf } from '../../../core/stores/resource-value';
import {
  countryFindings,
  localiseChecks,
  placesByName,
  sideIndicators,
  testLabel,
} from '../../../shared/analytics/two-source-checks';
import { SourceInfo } from '../../../interfaces/catalog';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { PlaceNames } from '../../../shared/geography/place-names';

/** Rows a test's table shows before "Show all". */
const FIRST_ROWS = 20;

interface SideView {
  readonly indicators: string;
  readonly datasetId: string;
  readonly dataset: string;
  readonly period: string;
  readonly sources: string;
  readonly sourceInfos: readonly SourceInfo[];
}

interface TestView {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly places: readonly CheckPlace[];
}

interface FindingView {
  readonly finding: CheckFinding;
  readonly level: string;
  readonly a: SideView;
  readonly b: SideView;
  readonly tests: readonly TestView[];
}

/**
 * Data operations, "Two sources" (ADR-0042): each two-source check of `checks.json` with both sides (indicator,
 * dataset, period, sources), the summary and one table per test (place, both values). Findings about the sources,
 * never values of the places: no colours of better or worse, no ranks, places listed by name.
 */
@Component({
  selector: 'lx-two-source-checks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollHintDirective,
    IconComponent,
    MatButton,
    RouterLink,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './two-source-checks.component.html',
  styleUrl: './two-source-checks.component.scss',
})
export class TwoSourceChecksComponent {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment);

  protected readonly checks = rxResource({ stream: () => this.dataSource.checks() });
  private readonly artifact = computed(() => {
    const value = valueOf(this.checks);
    return value ? localiseChecks(value, appLanguage()) : undefined;
  });
  protected readonly attribution = computed(() => this.artifact()?.credits?.attribution ?? '');
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected readonly findings = computed<readonly FindingView[]>(() => {
    // Read so the names are in place once the geography has loaded.
    this.geography.entities();
    const locale = formatLocale();
    return countryFindings(this.artifact(), this.countryCode).map((finding) => ({
      finding,
      level: this.catalog.levelName(finding.level as GeoLevel),
      a: this.side(finding.a),
      b: this.side(finding.b),
      tests: finding.tests.map((t) => this.test(finding, t, locale)),
    }));
  });

  constructor() {
    // A link from the dashboard names a finding (or the section): bring it into view once it is rendered.
    afterRenderEffect(() => {
      const id = this.fragment();
      if (id && this.findings().length > 0) {
        document.getElementById(id)?.scrollIntoView({ block: 'start' });
      }
    });
  }

  protected visible(test: TestView): readonly CheckPlace[] {
    return this.expanded().has(test.key) ? test.places : test.places.slice(0, FIRST_ROWS);
  }

  protected canExpand(test: TestView): boolean {
    return test.places.length > FIRST_ROWS;
  }

  protected toggle(key: string): void {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  }

  protected name(geoId: string): string {
    return this.placeNames.name(geoId);
  }

  protected number(value: number | undefined): string {
    return formatNumber(value);
  }

  protected r(value: number): string {
    return formatNumber(value, 2);
  }

  protected period(value: string): string {
    return formatPeriod(value);
  }

  private side(side: CheckSide): SideView {
    const dataset = this.catalog.dataset(side.datasetId);
    const names = sideIndicators(side).map(
      (id) => dataset?.indicators.find((i) => i.id === id)?.name ?? id,
    );
    const sourceInfos = this.catalog.sources(dataset?.sourceIds ?? []);
    return {
      indicators: names.join(' + '),
      datasetId: side.datasetId,
      dataset: dataset?.title ?? side.datasetId,
      period: formatPeriod(side.period),
      sources: sourceInfos.map((s) => s.name).join(', '),
      sourceInfos,
    };
  }

  private test(finding: CheckFinding, test: CheckTestResult, locale: string): TestView {
    return {
      key: `${finding.id}/${test.test}`,
      label: testLabel(test.test),
      count: test.count,
      places: placesByName(test.places, (id) => this.placeNames.name(id), locale),
    };
  }
}
