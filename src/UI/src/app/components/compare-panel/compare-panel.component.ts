import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButton } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { LineChartComponent, LineSeries } from '../charts/line-chart/line-chart.component';
import { IconComponent } from '../icon/icon.component';
import { IndicatorSelectComponent } from '../indicator-select/indicator-select.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { downloadCsv, slug } from '../../utils/export';
import { formatPeriod, formatValue } from '../../utils/format';
import { CATEGORICAL } from '../../utils/palette';
import { groupIndicators } from '../../utils/indicator-groups';
import { valueOf } from '../../utils/resource-value';
import { fold } from '../../utils/text';

/** Maximum entities compared at once (stays within the categorical palette, which is never cycled). */
export const MAX_COMPARED = 6;

/** Compare one indicator over time for up to {@link MAX_COMPARED} entities. */
@Component({
  selector: 'lx-compare-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatAutocompleteModule,
    MatButton,
    MatChipsModule,
    MatFormFieldModule,
    IconComponent,
    IndicatorSelectComponent,
    LineChartComponent,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './compare-panel.component.html',
  styleUrl: './compare-panel.component.scss',
})
export class ComparePanelComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  protected readonly max = MAX_COMPARED;

  protected readonly groups = computed(() => groupIndicators(this.catalog.indicatorOptions()));
  protected readonly indicatorKey = linkedSignal<string | null>(
    () => this.groups()[0]?.items[0]?.value ?? null,
  );
  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  protected readonly sources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );

  protected readonly index = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });

  /** Entities of the levels the dataset is published at; municipalities are labelled with their county. */
  protected readonly entityOptions = computed(() => {
    const levels = this.option()?.dataset.geoLevels ?? [];
    const order = this.catalog.country()?.levels.map((l) => l.id) ?? [];
    return this.geography
      .entities()
      .filter((e) => levels.includes(e.level))
      .map((e) => {
        const label =
          e.level === 'lau' && e.parentId
            ? `${e.name}, ${this.geography.name(e.parentId)}`
            : e.name;
        return { value: e.id, level: order.indexOf(e.level), label, search: fold(label) };
      })
      .sort((a, b) => a.level - b.level || a.label.localeCompare(b.label, 'ro'));
  });

  /** Keeps compatible places when the indicator changes; defaults to the country when nothing carries over. */
  protected readonly selection = linkedSignal<{ value: string }[], string[]>({
    source: this.entityOptions,
    computation: (options, previous) => {
      const available = new Set(options.map((o) => o.value));
      const kept = (previous?.value ?? []).filter((id) => available.has(id));
      if (kept.length > 0) {
        return kept;
      }
      return available.has(this.geography.countryCode)
        ? [this.geography.countryCode]
        : options.slice(0, 1).map((o) => o.value);
    },
  });

  /** Colour slot per entity, kept while it stays selected (colour follows the entity, never its position). */
  private readonly slots = linkedSignal<string[], ReadonlyMap<string, number>>({
    source: this.selection,
    computation: (ids, previous) => {
      const slots = new Map<string, number>();
      for (const id of ids) {
        const slot = previous?.value.get(id);
        if (slot !== undefined) {
          slots.set(id, slot);
        }
      }
      for (const id of ids) {
        if (!slots.has(id)) {
          const used = new Set(slots.values());
          slots.set(
            id,
            CATEGORICAL.findIndex((_, i) => !used.has(i)),
          );
        }
      }
      return slots;
    },
  });

  protected readonly query = signal('');
  private readonly labels = computed(
    () => new Map(this.entityOptions().map((o) => [o.value, o.label] as const)),
  );

  /** Up to 50 matches for the typed text, ignoring case and diacritics (ș/ş, ț/ţ, ă, â, î). */
  protected readonly suggestions = computed(() => {
    const q = fold(this.query().trim());
    const selected = new Set(this.selection());
    return this.entityOptions()
      .filter((o) => !selected.has(o.value) && (!q || o.search.includes(q)))
      .slice(0, 50);
  });

  protected entityName(id: string): string {
    return this.labels().get(id) ?? this.geography.name(id);
  }

  protected colorOf(id: string): string {
    return CATEGORICAL[this.slots().get(id) ?? 0];
  }

  protected add(id: string): void {
    this.selection.update((ids) =>
      ids.includes(id) || ids.length >= MAX_COMPARED ? ids : [...ids, id],
    );
  }

  protected remove(id: string): void {
    this.selection.update((ids) => ids.filter((x) => x !== id));
  }

  protected readonly series = computed<LineSeries[]>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    if (!index || !option || index.datasetId !== option.dataset.id) {
      return [];
    }
    return this.selection()
      .map((id) => ({
        id,
        name: this.geography.name(id),
        color: this.colorOf(id),
        points: index.series(option.indicator.id, id),
      }))
      .filter((s) => s.points.length > 0);
  });

  private readonly lookup = computed(
    () =>
      new Map(
        this.series().map(
          (s) => [s.id, new Map(s.points.map((p) => [p.period, p.value]))] as const,
        ),
      ),
  );
  protected readonly tablePeriods = computed(() =>
    [...new Set(this.series().flatMap((s) => s.points.map((p) => p.period)))].sort().reverse(),
  );

  protected cell(id: string, period: string): string {
    const o = this.option();
    return formatValue(
      this.lookup().get(id)?.get(period),
      o?.indicator.unit ?? '',
      o?.indicator.decimals ?? 0,
    );
  }

  protected period(p: string): string {
    return formatPeriod(p);
  }

  protected exportCsv(): void {
    const o = this.option();
    if (!o) {
      return;
    }
    const series = this.series();
    const rows = this.tablePeriods().map((p) => [
      p,
      ...series.map((s) => this.lookup().get(s.id)?.get(p) ?? null),
    ]);
    rows.push([
      `# ${o.dataset.title}; ${o.indicator.name} (${o.indicator.unit}); ${this.sources()
        .map((s) => s.attribution)
        .join(' | ')}`,
    ]);
    downloadCsv(
      `${slug(o.indicator.id)}-comparison.csv`,
      ['period', ...series.map((s) => `${s.name} (${s.id})`)],
      rows,
    );
  }
}
