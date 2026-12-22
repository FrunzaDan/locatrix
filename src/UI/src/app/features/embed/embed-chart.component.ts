import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { formatPeriod } from '../../core/i18n/format';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { categoricalColor } from '../../core/theme/palette';
import { COLOR_THEME, embedTheme, ThemeService } from '../../core/theme/theme.service';
import { valueFlag } from '../../shared/analytics/flags';
import {
  LineChartComponent,
  LineSeries,
} from '../../shared/charts/line-chart/line-chart.component';
import { isCategorical } from '../../shared/indicators/indicator-traits';
import { shareRows } from '../../shared/share/share-rows';
import { readChartParams } from '../../shared/share/share-embed';
import { DataDisclaimerComponent } from '../../shared/ui/data-disclaimer/data-disclaimer.component';
import { SourceAttributionComponent } from '../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { pageUrl } from '../../shared/url/embed';
import { PlaceNames } from '../../shared/geography/place-names';

/**
 * `/embed/chart` (UX wave 7, ADR-0080): one place's series of one indicator as the line chart, with its unit, period
 * range, credits and licences and a link to the place on Clar, for other sites to frame (like `/embed/map`, outside
 * the shell: no navigation, no tracking, no cookies). Parameters `place`, `dataset`, `indicator` (and `theme`); a
 * missing or unusable one gives a plain message, never a guess. Breaks and flags are drawn as the line chart does.
 */
@Component({
  selector: 'lx-embed-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DataDisclaimerComponent,
    LineChartComponent,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './embed-chart.component.html',
  styleUrl: './embed-chart.component.scss',
})
export class EmbedChartComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly places = inject(PlaceStore);
  private readonly colors = inject(COLOR_THEME);
  protected readonly appName = inject(APP_CONFIG).appName;

  /** Query params (router input binding). */
  readonly place = input<string>();
  readonly dataset = input<string>();
  readonly indicator = input<string>();
  /** `theme=light|dark`; without it, the system's (never the reader's stored choice). */
  readonly theme = input<string>();

  constructor() {
    const themes = inject(ThemeService);
    effect(() => themes.overrideWith(embedTheme(this.theme())));
    inject(DestroyRef).onDestroy(() => themes.overrideWith(null));
  }

  private readonly params = computed(() =>
    readChartParams({ place: this.place(), dataset: this.dataset(), indicator: this.indicator() }),
  );
  protected readonly entity = computed(() => {
    const p = this.params();
    return p ? this.geography.entity(this.geography.currentId(p.place)) : undefined;
  });
  private readonly file = rxResource({
    params: () => {
      const e = this.entity();
      return e ? { level: e.level, id: e.id } : undefined;
    },
    stream: ({ params }) => this.places.place(params.level, params.id),
  });

  /** The place's row of the asked indicator, or null when the place does not have it. */
  protected readonly row = computed(() => {
    const p = this.params();
    const file = valueOf(this.file);
    if (!p || !file) {
      return null;
    }
    return (
      shareRows(file, this.catalog.datasets()).find(
        (r) => r.dataset.id === p.dataset && r.indicator.id === p.indicator,
      ) ?? null
    );
  });

  protected readonly series = computed<LineSeries[]>(() => {
    const row = this.row();
    const entity = this.entity();
    if (!row || !entity || row.series.length < 2 || isCategorical(row.indicator)) {
      return [];
    }
    return [
      {
        id: row.indicator.id,
        name: this.placeNames.name(entity.id),
        color: categoricalColor(0, this.colors()),
        points: row.series.map((p) => ({
          period: p.period,
          value: p.value,
          flag: valueFlag(row.dataset, p.flag),
        })),
      },
    ];
  });

  protected readonly title = computed(() => {
    const row = this.row();
    const entity = this.entity();
    return row && entity ? `${row.indicator.name}, ${this.placeNames.name(entity.id)}` : '';
  });
  protected readonly range = computed(() => {
    const points = this.row()?.series ?? [];
    return points.length > 1
      ? `${formatPeriod(points[0].period)} – ${formatPeriod(points[points.length - 1].period)}`
      : '';
  });
  protected readonly sources = computed(() =>
    this.catalog.sources(this.row()?.dataset.sourceIds ?? []),
  );
  protected readonly placeUrl = computed(() => {
    const id = this.entity()?.id;
    return id ? pageUrl(document.baseURI, `places/${encodeURIComponent(id)}`) : '';
  });

  /** One plain line about what is wrong with the address; null when the chart can be drawn or is loading. */
  protected readonly problem = computed<string | null>(() => {
    if (!this.params()) {
      return $localize`:Message in the embedded chart when its address lacks a place, dataset or indicator@@shareCard.embed.noParams:This chart needs a place, a dataset and an indicator in its address.`;
    }
    if (!this.catalog.catalog() || this.geography.entities().length === 0) {
      return null;
    }
    if (!this.entity()) {
      return $localize`:Message in the embedded chart when the place is unknown@@shareCard.embed.noPlace:There is no such place.`;
    }
    if (this.file.error()) {
      return $localize`:Message in the embedded chart when the place's values failed to load@@shareCard.embed.failed:The values could not be loaded.`;
    }
    if (this.file.isLoading() || !valueOf(this.file)) {
      return null;
    }
    if (!this.row()) {
      return $localize`:Message in the embedded chart when the place has no values of that indicator@@shareCard.embed.noIndicator:This place has no values of that indicator.`;
    }
    return this.series().length === 0
      ? $localize`:Message in the embedded chart when the indicator has fewer than two values to draw@@shareCard.embed.noLine:This indicator has too few values for this place to draw a line.`
      : null;
  });
}
