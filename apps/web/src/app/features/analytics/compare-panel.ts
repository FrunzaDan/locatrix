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
import { CatalogStore } from '../../data-access/catalog-store';
import { GeographyStore } from '../../data-access/geography-store';
import { ObservationStore } from '../../data-access/observation-store';
import { parseIndicatorKey } from '../../domain/models/catalog';
import { LineChart, LineSeries } from '../../shared/ui/charts/line-chart';
import { Icon } from '../../shared/ui/icon';
import { IndicatorSelect } from '../../shared/ui/indicator-select';
import { SourceAttribution } from '../../shared/ui/source-attribution';
import { ViewState } from '../../shared/ui/view-state';
import { downloadCsv, slug } from '../../shared/util/export';
import { formatPeriod, formatValue } from '../../shared/util/format';
import { CATEGORICAL } from '../../shared/util/palette';
import { groupIndicators } from '../../data-access/indicator-groups';
import { valueOf } from '../../data-access/resource-value';

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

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
    Icon,
    IndicatorSelect,
    LineChart,
    SourceAttribution,
    ViewState,
  ],
  template: `
    <div class="controls">
      <lx-indicator-select
        [groups]="groups()"
        [value]="indicatorKey()"
        (valueChange)="indicatorKey.set($event)"
      />
      <mat-form-field class="entities">
        <mat-label>Places (up to {{ max }})</mat-label>
        <mat-chip-grid #chips aria-label="Places to compare">
          @for (id of selection(); track id) {
            <mat-chip-row (removed)="remove(id)">
              <span class="swatch" [style.background]="colorOf(id)" aria-hidden="true"></span
              >{{ entityName(id) }}
              <button matChipRemove type="button" [attr.aria-label]="'Remove ' + entityName(id)">
                <lx-icon name="cancel" [size]="18" />
              </button>
            </mat-chip-row>
          }
          <input
            #search
            [matChipInputFor]="chips"
            [matAutocomplete]="auto"
            [disabled]="selection().length >= max"
            [placeholder]="selection().length >= max ? 'Maximum reached' : 'Type to add a place…'"
            (input)="query.set(search.value)"
          />
        </mat-chip-grid>
        <mat-autocomplete
          #auto
          (optionSelected)="add($event.option.value); search.value = ''; query.set('')"
        >
          @for (o of suggestions(); track o.value) {
            <mat-option [value]="o.value">{{ o.label }}</mat-option>
          }
        </mat-autocomplete>
      </mat-form-field>
    </div>

    @if (index.error()) {
      <lx-view-state kind="error" message="Observations for this dataset could not be loaded." />
    } @else if (index.isLoading()) {
      <lx-view-state kind="loading" message="Loading observations…" />
    } @else if (series().length === 0) {
      <lx-view-state kind="empty" message="Select one or more places to compare." />
    } @else {
      <lx-line-chart
        [series]="series()"
        [unit]="option()?.indicator?.unit ?? ''"
        [decimals]="option()?.indicator?.decimals ?? 0"
        [height]="340"
      />

      <div class="table-head">
        <h3>Table view</h3>
        <button matButton="outlined" type="button" (click)="exportCsv()">
          <lx-icon name="download" matButtonIcon /> CSV
        </button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Period</th>
              @for (s of series(); track s.id) {
                <th scope="col" class="num">
                  <span class="swatch" [style.background]="s.color" aria-hidden="true"></span
                  >{{ s.name }}
                </th>
              }
            </tr>
          </thead>
          <tbody>
            @for (p of tablePeriods(); track p) {
              <tr>
                <th scope="row">{{ period(p) }}</th>
                @for (s of series(); track s.id) {
                  <td class="num lx-num">{{ cell(s.id, p) }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
    <lx-source-attribution class="attribution" [sources]="sources()" />
  `,
  styles: `
    :host {
      display: block;
    }
    .controls {
      display: grid;
      grid-template-columns: minmax(240px, 1fr) minmax(280px, 2fr);
      gap: 16px;
      margin-bottom: 16px;
    }
    .entities {
      width: 100%;
    }
    .swatch {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 2px;
      margin-right: 6px;
    }
    .table-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 16px;
    }
    h3 {
      margin: 0;
      font-size: 13px;
      color: var(--lx-text-secondary);
    }
    .table-wrap {
      max-height: 320px;
      overflow: auto;
      border: 1px solid var(--lx-border);
      border-radius: 8px;
      margin-top: 8px;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      font-size: 13px;
    }
    th,
    td {
      padding: 6px 12px;
      border-bottom: 1px solid var(--lx-border);
      text-align: left;
      white-space: nowrap;
    }
    thead th {
      position: sticky;
      top: 0;
      background: var(--lx-surface);
      font-weight: 600;
    }
    .num {
      text-align: right;
    }
    .swatch {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 2px;
      margin-right: 6px;
    }
    .attribution {
      margin-top: 12px;
    }
    @media (max-width: 860px) {
      .controls {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class ComparePanel {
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
