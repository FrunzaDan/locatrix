import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { kindLabel } from '../../core/data/indicator-kind';
import {
  formatDate,
  formatNumber,
  formatPeriod,
  formatRank,
  formatValue,
} from '../../core/i18n/format';
import { lowerFirst } from '../../core/i18n/text';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { ContentStore } from '../../core/stores/content-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { percentileWords } from '../analytics/distribution';
import { flagMeaning } from '../analytics/flag-meaning';
import { flagTitle, valueFlag } from '../analytics/flags';
import { rankOrder } from '../analytics/insights';
import { categoryLabel, isRanked, traitNotes, rankDirection } from '../indicators/indicator-traits';
import { ItemsListComponent } from '../items/items-list.component';
import { itemParts, ItemsSelection, placeAndInside, selectItems } from '../items/items-select';
import { COUNT_LAYERS_VIEW, countLayers, countMapLink } from '../map/count-layers';
import { ConnectionsService } from '../knowledge/connections.service';
import { AnalyticsLinksComponent } from '../ui/analytics-links/analytics-links.component';
import { ConnectedDataComponent } from '../ui/connected-data/connected-data.component';
import { IconComponent } from '../ui/icon/icon.component';
import { ValueFlagComponent } from '../ui/value-flag/value-flag.component';
import { ViewStateComponent } from '../ui/view-state/view-state.component';
import {
  compareLink,
  datasetLink,
  exploreLink,
  godsEyeLink,
  placeLink,
  sourceLink,
} from '../url/app-links';
import {
  directionWords,
  placeRank,
  relatedPeriod,
  ValueDetailsData,
  valueMaker,
  whichOnes,
} from './value-details';
import { PlaceNames } from '../geography/place-names';
import { countOfText, countsBehind, countUnit } from '../analytics/small-groups';

/** At most this many of a dataset's source pages are listed; the dataset page lists them all. */
const URLS = 5;

/**
 * A value's details (ADR-0084), in five parts: the value (place, period, value with its unit, rank and percentile,
 * the source's flags, whether the source published it or Clar computed it); what it measures (description,
 * direction, the indicator's notes, the dataset's notes); which ones, for a count (its own records, another source's
 * register of the same things shown as that source's with both counts, or "the source gives only totals" with its
 * table); its connected data with the place's own values (ADR-0100); and its sources (publisher, licence, attribution, table, source pages, dates, version, onward links).
 * Every value comes from the published files. A CDK dialog: modal, focus kept inside and returned, Escape closes it.
 */
@Component({
  selector: 'lx-value-details-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnalyticsLinksComponent,
    ConnectedDataComponent,
    IconComponent,
    ItemsListComponent,
    MatIconButton,
    RouterLink,
    ValueFlagComponent,
    ViewStateComponent,
  ],
  templateUrl: './value-details-dialog.component.html',
  styleUrl: './value-details-dialog.component.scss',
})
export class ValueDetailsDialogComponent {
  protected readonly data = inject<ValueDetailsData>(DIALOG_DATA);
  private readonly dialog = inject<DialogRef<unknown>>(DialogRef);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly places = inject(PlaceStore);
  protected readonly appName = inject(APP_CONFIG).appName;

  constructor() {
    // The description, the notes and the source pages are outside the core catalog (ADR-0044): asked for on open.
    this.catalog.loadDescriptions(this.data.datasetId);
    this.catalog.loadDetails();
    if (this.data.openAt === 'connected') {
      // Once, when everything above the panel has its height, so nothing pushes it away again.
      const opened = afterRenderEffect(() => {
        if (this.connectedText() && this.aboveSettled()) {
          opened.destroy();
          untracked(() => this.toConnected());
        }
      });
    }
  }

  protected readonly option = computed(() =>
    this.catalog.indicatorOption({
      datasetId: this.data.datasetId,
      indicatorId: this.data.indicatorId,
    }),
  );
  protected readonly place = computed(() => this.geography.entity(this.data.placeId));
  /** The place when the maps draw its level; else null. */
  private readonly drawnPlace = computed(() => {
    const place = this.place();
    return place && this.catalog.boundaryLevels().includes(place.level) ? place : null;
  });
  protected readonly placeName = computed(() => this.placeNames.name(this.data.placeId));
  protected readonly title = computed(() => {
    const indicator = this.option()?.indicator.name ?? this.data.indicatorId;
    const place = this.placeName();
    const period = formatPeriod(this.data.period);
    return $localize`:Title of a value's details dialog; INDICATOR e.g. Museums, PLACE the place, PERIOD e.g. 2025@@valueDetails.dialog.title:${indicator}:indicator: in ${place}:place:, ${period}:period:`;
  });

  // 1. The value.
  protected readonly value = computed(() => {
    const o = this.option();
    if (!o) {
      return '';
    }
    return (
      categoryLabel(o.indicator, this.data.value) ??
      formatValue(this.data.value, o.indicator.unit, o.indicator.decimals)
    );
  });
  protected readonly period = formatPeriod(this.data.period);
  protected readonly flag = computed(() => valueFlag(this.option()?.dataset, this.data.flag));
  protected readonly flagText = computed(() => {
    const f = this.flag();
    return f ? flagTitle(f) : null;
  });
  protected readonly kind = computed(() => kindLabel(this.option()?.indicator));
  protected readonly maker = computed(() => {
    const o = this.option();
    return o ? valueMaker(o.indicator, this.place()?.level) : 'source';
  });

  /** The place's file (ADR-0037), for the rank of its latest value; null when its level has none. */
  private readonly placeFile = rxResource({
    params: () => {
      const p = this.place();
      return p && this.option() && isRanked(this.option()?.indicator) ? p : undefined;
    },
    stream: ({ params }) => this.places.place(params.level, params.id),
  });
  /** The same file for every figure, ranked or not: how many places of the level have a value. */
  private readonly levelFile = rxResource({
    params: () => (this.option() ? this.place() : undefined),
    stream: ({ params }) => this.places.place(params.level, params.id),
  });
  /** What the links into Analytics need (ADR-0125); null while unknown, or where the file does not have the figure. */
  protected readonly valuesAtLevel = computed(
    () =>
      valueOf(this.levelFile)
        ?.datasets.find((d) => d.id === this.data.datasetId)
        ?.indicators.find((i) => i.id === this.data.indicatorId)?.latest?.of ?? null,
  );
  /** "3rd highest of 42" and "Higher than 95 % of counties"; null when the value has no rank. */
  protected readonly rank = computed(() => {
    const o = this.option();
    const p = this.place();
    const r = placeRank(valueOf(this.placeFile), this.data);
    if (!o || !p || !r || !p.parentId) {
      return null;
    }
    const direction = rankDirection(o.indicator);
    return {
      rank: formatRank(r.rank, r.of, rankOrder(direction)),
      percentile: percentileWords(
        { rank: r.rank, of: r.of, tied: r.tied, percentile: r.percentile ?? null },
        direction,
        lowerFirst(this.catalog.levelPlural(p.level)),
      ),
    };
  });

  /** "3 of 11 candidates": the counts behind a share or rate (ADR-0103); null when the catalog names none. */
  protected readonly madeOf = computed(() => {
    const indicator = this.option()?.indicator;
    const counts = indicator && countsBehind(valueOf(this.placeFile), indicator, this.data.period);
    return counts ? countOfText(counts, countUnit(this.catalog, indicator)) : null;
  });

  // 2. What it measures.
  protected readonly description = computed(() =>
    this.catalog.indicatorDescription(this.data.datasetId, this.data.indicatorId),
  );
  protected readonly descriptionLoading = computed(
    () => this.catalog.descriptionsState(this.data.datasetId)?.status === 'loading',
  );
  protected readonly direction = computed(() => {
    const o = this.option();
    return o && !o.indicator.categories ? directionWords(o.indicator.direction) : null;
  });
  protected readonly traitNotes = computed(() => traitNotes(this.option()?.indicator));
  private readonly details = computed(() => this.catalog.datasetDetails(this.data.datasetId));
  protected readonly notes = computed(() => this.details()?.notes ?? []);
  protected readonly detailsFailed = computed(() => !!this.catalog.detailsResource.error());

  // 3. Which ones.
  protected readonly whichOnes = computed(() => {
    const o = this.option();
    return o ? whichOnes(o.dataset, o.indicator, (id) => this.catalog.dataset(id)) : null;
  });
  /** The dataset whose records are listed: this one's, or the related register's. */
  private readonly listed = computed(() => {
    const w = this.whichOnes();
    const o = this.option();
    if (!w || !o || w.kind === 'totals') {
      return null;
    }
    return w.kind === 'own'
      ? { dataset: o.dataset, indicator: o.indicator, own: true }
      : { dataset: w.dataset, indicator: w.indicator, own: false };
  });
  /** The place and every place inside it: whose records count in its value. */
  private readonly inside = computed(() =>
    placeAndInside(this.data.placeId, (id) => this.geography.children(id)),
  );
  private readonly itemsFile = rxResource({
    params: () => {
      const l = this.listed();
      if (!l?.dataset.items) {
        return undefined;
      }
      const parts = itemParts(
        l.dataset.items.parts[l.indicator.id] ?? [],
        this.geography.entity(this.data.placeId)?.parentId,
        this.inside(),
      );
      return { datasetId: l.dataset.id, indicatorId: l.indicator.id, parts };
    },
    stream: ({ params }) =>
      params ? this.dataSource.items(params.datasetId, params.indicatorId, params.parts) : of(null),
  });
  protected readonly itemsLoading = this.itemsFile.isLoading;
  protected readonly itemsFailed = computed(() => !!this.itemsFile.error());
  /** The listed records of the place (and of every place inside it), in their period. */
  protected readonly list = computed<{
    readonly datasetId: string;
    readonly indicatorId: string;
    readonly own: boolean;
    readonly period: string | null;
    readonly selection: ItemsSelection | null;
  } | null>(() => {
    const l = this.listed();
    const file = valueOf(this.itemsFile);
    if (!l || !file) {
      return null;
    }
    const inside = this.inside();
    const period = l.own
      ? this.data.period
      : relatedPeriod(file, l.indicator.id, inside, this.data.period);
    return {
      datasetId: l.dataset.id,
      indicatorId: l.indicator.id,
      own: l.own,
      period,
      selection: period ? selectItems(file, l.indicator.id, period, inside) : null,
    };
  });
  /** The map layers that show the listed records (ADR-0120); null when none does. */
  protected readonly onMap = computed(() => {
    const l = this.listed();
    return l
      ? countLayers(
          this.content.view(COUNT_LAYERS_VIEW),
          { datasetId: l.dataset.id, indicatorId: l.indicator.id },
          this.catalog.overlays(),
        )
      : null;
  });
  /** The map with the listed things of the place, and why some are not on it. */
  protected readonly thingsOnMap = computed(() => {
    const onMap = this.onMap();
    const l = this.list();
    if (!onMap || !l?.period || !l.selection?.items.length) {
      return null;
    }
    const link = countMapLink(onMap, l.period, this.drawnPlace()?.id ?? null);
    return link ? { link, partial: onMap.partial } : null;
  });
  /** "3 records: the published value is 3." (own records) */
  protected readonly ownSummary = computed(() => {
    const l = this.list();
    const o = this.option();
    if (!l?.own || !l.selection || !o) {
      return '';
    }
    const records = formatNumber(l.selection.items.length);
    const total = formatValue(l.selection.total, o.indicator.unit, o.indicator.decimals);
    return l.selection.weighted
      ? $localize`:In a value's details, under Which ones, when each record adds more than one (rooms of hotels); RECORDS how many records, TOTAL what they add up to with its unit@@valueDetails.which.ownWeighted:Listed by the source here: ${records}:records:; what each counts adds up to the value, ${total}:total:.`
      : $localize`:In a value's details, under Which ones; RECORDS how many records, TOTAL the value with its unit@@valueDetails.which.own:Listed by the source here: ${records}:records:; the value is ${total}:total:.`;
  });
  /**
   * The two counts side by side (ADR-0084): "INS TEMPO-Online gives only the total: 26 (2026)." and "Another source's
   * register, Accommodation (SITUR), lists 49 here (2026)." Never the second as the first's records.
   */
  protected readonly relatedText = computed(() => {
    const w = this.whichOnes();
    const l = this.list();
    const o = this.option();
    if (w?.kind !== 'related' || !l || !o) {
      return null;
    }
    const source = this.catalog.sources(o.dataset.sourceIds)[0]?.name ?? o.dataset.title;
    const value = this.value();
    const period = this.period;
    const totalOnly = $localize`:In a value's details, under Which ones, when the value's source publishes only the count; SOURCE its name, VALUE the count with its unit, PERIOD e.g. 2026@@valueDetails.which.totalOnly:${source}:source: gives only the total for each place: ${value}:value: (${period}:period:).`;
    const register = `${w.dataset.title}: ${w.indicator.name}`;
    if (!l.selection || !l.period) {
      return {
        totalOnly,
        other: $localize`:In a value's details, under Which ones, when another source's register of the same things lists none in the place; REGISTER the other dataset and indicator@@valueDetails.which.relatedNone:Another source's register, ${register}:register:, lists none here.`,
      };
    }
    const count = formatValue(l.selection.total, w.indicator.unit, w.indicator.decimals);
    const otherPeriod = formatPeriod(l.period);
    return {
      totalOnly,
      other: $localize`:In a value's details, under Which ones, another source's register of the same kind of things; REGISTER the other dataset and indicator, COUNT its count with its unit, PERIOD e.g. 2026@@valueDetails.which.related:Another source's register, ${register}:register:, lists ${count}:count: here (${otherPeriod}:period:). The two sources count in their own ways, so the numbers need not match.`,
    };
  });

  // 4. Connected data: the panel's own; here only how to reach it.
  private readonly connected = inject(ConnectionsService);
  private readonly connectedPanel = viewChild(ConnectedDataComponent);
  /** "Connected data: 12", as many as the panel lists; null while it loads and when nothing is connected. */
  protected readonly connectedText = computed(() => {
    const count = this.connected.loading()
      ? 0
      : this.connected.count(this.data, this.place()?.level ?? null);
    const shown = formatNumber(count);
    return count > 0
      ? $localize`:Button near the top of a value's details that goes down to the figures connected to it; COUNT how many@@valueDetails.connected.jump:Connected data: ${shown}:count:`
      : null;
  });
  private readonly aboveSettled = computed(
    () =>
      !this.descriptionLoading() &&
      !this.catalog.detailsResource.isLoading() &&
      !this.itemsLoading() &&
      !this.placeFile.isLoading(),
  );

  protected toConnected(): void {
    this.connectedPanel()?.reveal();
  }

  // 5. Sources.
  protected readonly sources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []).map((s) => ({
      ...s,
      about: sourceLink(s.id),
    })),
  );
  protected readonly table = computed(() => this.option()?.indicator.table ?? null);
  protected readonly sourceUrls = computed(() => (this.details()?.sourceUrls ?? []).slice(0, URLS));
  protected readonly moreUrls = computed(() =>
    Math.max(0, (this.details()?.sourceUrls.length ?? 0) - URLS),
  );
  protected readonly retrieved = computed(() =>
    formatDate(this.option()?.dataset.provenance.retrievedAt),
  );
  protected readonly sourceUpdated = computed(() => {
    const at = this.option()?.dataset.provenance.sourceUpdatedAt;
    return at ? formatDate(at) : null;
  });
  protected readonly datasetPage = datasetLink(this.data.datasetId, this.data.indicatorId);
  protected readonly downloads = datasetLink(this.data.datasetId);
  protected readonly overTime = compareLink(
    { datasetId: this.data.datasetId, indicatorId: this.data.indicatorId },
    [this.data.placeId],
  );
  protected readonly placePage = placeLink(this.data.placeId, this.data);
  /** Every place's value on the maps, this place selected; null when the maps do not draw its level. */
  protected readonly maps = computed(() => {
    const place = this.drawnPlace();
    if (!place) {
      return null;
    }
    const { period } = this.data;
    return {
      explore: exploreLink(this.data, { level: place.level, period, place: place.id }),
      godsEye: godsEyeLink(this.data, { period, place: place.id }),
    };
  });
  protected readonly closeLabel = $localize`:Accessible name of the button that closes a value's details@@valueDetails.dialog.close:Close`;

  /** "Open the source table TUR101C". */
  protected tableLabel(code: string): string {
    return $localize`:In a value's details, link to the source's own table the value comes from; CODE e.g. TUR101C@@valueDetails.which.openTable:Open the source table ${code}:code:`;
  }

  protected readonly flagMeaning = flagMeaning;

  protected close(): void {
    this.dialog.close();
  }
}
