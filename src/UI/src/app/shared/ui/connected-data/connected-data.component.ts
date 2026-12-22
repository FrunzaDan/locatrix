import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { PlaceStore } from '../../../core/stores/place-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { IndicatorOption, IndicatorRef, indicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { ValueFlag, valueFlag } from '../../analytics/flags';
import { categoryLabel, isRanked } from '../../indicators/indicator-traits';
import {
  Connection,
  ConnectionKind,
  CONNECTIONS_SHOWN,
  latestOf,
  patternFit,
} from '../../knowledge/connections';
import { ConnectionsService } from '../../knowledge/connections.service';
import { KnowledgeService } from '../../knowledge/knowledge.service';
import { AppLink, correlationLink, datasetLink } from '../../url/app-links';
import { IconComponent } from '../icon/icon.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import {
  FIT_LABELS,
  KIND_LABELS,
  patternSentence,
  showAllLabel,
  showAllName,
  yearsNote,
} from './connected-texts';

/** The place's own latest value of a connected figure. */
interface PlaceValue {
  readonly value: string;
  readonly period: string;
  readonly flag: ValueFlag | null;
}

interface Row {
  readonly key: string;
  readonly name: string;
  /** The dataset, and the source where another source is the point. */
  readonly from: string;
  readonly link: AppLink;
  readonly pattern: string | null;
  readonly years: string | null;
  readonly fit: string | null;
  /** Null when no place is given or its file is not read; `none` when the place has no value. */
  readonly here: PlaceValue | 'none' | null;
}

interface Group {
  readonly kind: ConnectionKind;
  readonly label: string;
  readonly rows: readonly Row[];
  readonly showAll: { readonly text: string; readonly name: string } | null;
}

let nextId = 0;

/**
 * "Connected data" (ADR-0100): what a figure belongs with, in groups in plain words (other sources of the same thing,
 * patterns across places, what it is worked out from…), each row one step onward. With a place, each row also shows the
 * place's own latest value and, for a pattern, whether the place fits it. Names come from the knowledge file, the
 * patterns' numbers from `links.json`, the place's values from its file: nothing is computed but `patternFit`. The files
 * load when the panel is first drawn; it draws nothing where the country publishes no knowledge or nothing is
 * connected. Patterns are associations across places, and the panel says so.
 *
 * Exception to "shared components inject no services" (like `lx-indicator-select`): four pages show it with only a
 * reference to a figure in hand.
 */
@Component({
  selector: 'lx-connected-data',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, RouterLink, ValueFlagComponent, ViewStateComponent],
  templateUrl: './connected-data.component.html',
  styleUrl: './connected-data.component.scss',
})
export class ConnectedDataComponent {
  readonly indicator = input.required<IndicatorRef>();
  /** The place whose own values the rows show; none on a dataset's page. */
  readonly placeId = input<string | null>(null);
  /** `card`: a section of a page (heading 2); `part`: a part of a dialog (heading 3). */
  readonly look = input<'card' | 'part'>('card');
  /** A link was followed: a dialog closes itself. */
  readonly followed = output<void>();

  private readonly knowledge = inject(KnowledgeService);
  private readonly connected = inject(ConnectionsService);
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly places = inject(PlaceStore);

  protected readonly headingId = `lx-connected-data-${nextId++}`;

  constructor() {
    this.connected.load();
  }

  private readonly key = computed(() => indicatorKey(this.indicator()));
  private readonly own = computed(() => this.catalog.indicatorOption(this.indicator()));
  private readonly place = computed(() => {
    const id = this.placeId();
    return id ? this.geography.entity(id) : undefined;
  });
  private readonly connections = computed(() =>
    this.connected.of(this.indicator(), this.place()?.level ?? null),
  );

  protected readonly state = computed<'none' | 'loading' | 'failed' | 'ready'>(() => {
    if (!this.knowledge.published() || !this.own()) {
      return 'none';
    }
    if (this.knowledge.failed()) {
      return 'failed';
    }
    if (this.connected.loading()) {
      return 'loading';
    }
    return this.connections().length > 0 ? 'ready' : 'none';
  });
  protected readonly patternsFailed = this.connected.patternsFailed;

  /** What the figure measures, whoever measures it: the concept's name and sentence. */
  protected readonly concept = computed(() => {
    const concept = this.knowledge.concept(this.indicator());
    return concept
      ? {
          name: this.knowledge.text(concept.name),
          description: this.knowledge.text(concept.description),
        }
      : null;
  });

  private readonly placeFile = rxResource({
    params: () => (this.state() === 'ready' ? this.place() : undefined),
    stream: ({ params }) => this.places.place(params.level, params.id),
  });
  protected readonly valuesFailed = computed(() => !!this.placeFile.error());

  /** The groups shown in full; a new figure starts again with the first rows of each. */
  private readonly expanded = linkedSignal<string, ReadonlySet<ConnectionKind>>({
    source: this.key,
    computation: () => new Set(),
  });

  protected readonly groups = computed<Group[]>(() =>
    this.connections().map((g) => {
      const all = this.expanded().has(g.kind) || g.items.length <= CONNECTIONS_SHOWN;
      const label = KIND_LABELS[g.kind];
      return {
        kind: g.kind,
        label,
        rows: (all ? g.items : g.items.slice(0, CONNECTIONS_SHOWN)).flatMap((c) => {
          const option = this.catalog.indicatorOption(c.ref);
          return option ? [this.row(g.kind, c, option)] : [];
        }),
        showAll: all
          ? null
          : { text: showAllLabel(g.items.length), name: showAllName(g.items.length, label) },
      };
    }),
  );
  protected readonly hasPatterns = computed(() =>
    this.connections().some((g) => g.kind === 'goes-with'),
  );
  protected readonly hasFit = computed(() => this.groups().some((g) => g.rows.some((r) => r.fit)));

  protected expand(kind: ConnectionKind): void {
    this.expanded.update((kinds) => new Set([...kinds, kind]));
  }

  protected retry(): void {
    this.connected.retry();
  }

  private row(kind: ConnectionKind, c: Connection, option: IndicatorOption): Row {
    const { dataset, indicator } = option;
    const sources = this.catalog.sources(dataset.sourceIds).map((s) => s.name);
    const fit = this.fit(c, option);
    return {
      key: c.key,
      name: indicator.name,
      from:
        kind === 'other-source' && sources.length > 0
          ? `${dataset.title} · ${sources.join(', ')}`
          : dataset.title,
      link:
        kind === 'goes-with' || kind === 'asked-with'
          ? correlationLink(this.indicator(), c.ref, {
              level: c.level,
              xPeriod: c.periods?.own,
              yPeriod: c.periods?.other,
            })
          : datasetLink(dataset.id, indicator.id),
      pattern: c.link
        ? patternSentence(
            this.catalog.levelCount(c.level as GeoLevel | null, c.link.n),
            c.link.spearmanRho,
          )
        : null,
      years: c.periods ? yearsNote(c.periods.own, c.periods.other) : null,
      fit: fit ? FIT_LABELS[fit] : null,
      here: this.here(option),
    };
  }

  private here({ ref, dataset, indicator }: IndicatorOption): Row['here'] {
    const file = valueOf(this.placeFile);
    if (!file) {
      return null;
    }
    const latest = latestOf(file, ref);
    return latest
      ? {
          value:
            categoryLabel(indicator, latest.value) ??
            formatValue(latest.value, indicator.unit, indicator.decimals),
          period: formatPeriod(latest.period),
          flag: valueFlag(dataset, latest.flag),
        }
      : 'none';
  }

  /** A sensitive or categorical value has no position (ADR-0048), so nothing is said of the place. */
  private fit(c: Connection, option: IndicatorOption) {
    const own = this.own();
    const file = valueOf(this.placeFile);
    return own && file && isRanked(own.indicator) && isRanked(option.indicator)
      ? patternFit(
          c,
          { latest: latestOf(file, own.ref), indicator: own.indicator },
          { latest: latestOf(file, option.ref), indicator: option.indicator },
        )
      : null;
  }
}
