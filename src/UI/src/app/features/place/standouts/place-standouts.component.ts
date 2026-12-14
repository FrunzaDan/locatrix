import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { themedColor } from '../../../core/theme/palette';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { SourceInfo } from '../../../interfaces/catalog';
import {
  placeFileValue,
  placeStandouts,
  standoutClasses,
  standoutClassOf,
  standoutsLink,
} from '../../../shared/analytics/standouts';
import {
  controlName,
  rankText,
  rankWording,
  signedZ,
  STANDOUT_CAUTION,
  STANDOUT_COVERAGE,
  STANDOUT_METHOD,
  STANDOUT_PLACES,
  standoutSideText,
} from '../../../shared/analytics/standouts-texts';
import { hasBetterSide } from '../../../shared/indicators/indicator-traits';
import { AppLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../../shared/ui/value-flag/value-flag.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { ValueDetailsButtonComponent } from '../../../shared/value-details/value-details-button.component';
import { ValueFlag, valueFlag } from '../../../shared/analytics/flags';
import { whenVisible } from '../when-visible';

/** One stand-out as the section shows it. */
interface StandoutRow {
  readonly key: string;
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly name: string;
  readonly period: string;
  readonly periodText: string;
  /** The published value from the place file, with its flag; null when the file has none in that period. */
  readonly value: number | null;
  readonly valueText: string;
  readonly flagCode: string | null;
  readonly flag: ValueFlag | null;
  readonly rank: string;
  readonly expectedRank: string;
  /** The labels of the two numbers: the share of places done better than, or the value percentile. */
  readonly rankLabel: string;
  readonly expectedLabel: string;
  readonly z: string;
  readonly side: string;
  readonly color: string;
  readonly sources: readonly SourceInfo[];
  readonly open: AppLink;
}

/**
 * "Its largest deviations for its size and wealth" (ADR-0087): the indicators on which the place's percentile rank sits
 * at least the file's threshold of residual SDs from what its controls' ranks predict (`standouts/<CC>/<level>.json`),
 * largest |z| first; not rare events (most municipalities have some, so the words never say "unusual"),
 * each with its value from the place file, rank against expected rank, z, the words of its side (better or worse with
 * a direction, above or below without), its source, the value's details and a link to the Analytics tab on it. Ask
 * and point: no verdict; the notes say a stand-out can be a data error, a one-off, a definition, or real. The level's
 * file loads only when the section nears the viewport; nothing shows where the country publishes none.
 */
@Component({
  selector: 'lx-place-standouts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IconComponent,
    SourceChipComponent,
    ValueDetailsButtonComponent,
    ValueFlagComponent,
    ViewStateComponent,
  ],
  templateUrl: './place-standouts.component.html',
  styleUrl: './place-standouts.component.scss',
})
export class PlaceStandoutsComponent {
  /** The page's place. */
  readonly place = input.required<GeoEntity>();
  /** The place's own file, already loaded by the page: the values are read from it. */
  readonly file = input<PlaceArtifact | null | undefined>(null);

  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly theme = inject(COLOR_THEME);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;

  protected readonly caution = STANDOUT_CAUTION;
  protected readonly notes = [STANDOUT_PLACES, STANDOUT_METHOD, STANDOUT_COVERAGE];

  /** Set when the section nears the viewport: only then is the level's file loaded. */
  private readonly wanted = signal(false);
  private readonly standoutsFile = rxResource({
    params: () => (this.wanted() ? { level: this.place().level } : undefined),
    stream: ({ params }) => this.dataSource.standouts(this.countryCode, params.level),
  });
  protected readonly artifact = computed(() => valueOf(this.standoutsFile));
  protected readonly loading = computed(() => this.standoutsFile.isLoading());

  protected readonly threshold = computed(() => {
    const z = this.artifact()?.minAbsZ ?? null;
    return formatNumber(z, z !== null && !Number.isInteger(z) ? 1 : 0);
  });
  protected readonly tested = computed(() => formatNumber(this.artifact()?.indicators.length));

  /** The controls with their periods ("Size: Population density, 2026"), each with its source. */
  protected readonly controls = computed(() =>
    (this.artifact()?.controls ?? []).map((c) => {
      const option = this.catalog.indicatorOption(c.indicator);
      return {
        id: c.id,
        text: `${controlName(c.id)}: ${option?.indicator.name ?? c.indicator.indicatorId}, ${formatPeriod(c.indicator.period)}`,
        datasetId: c.indicator.datasetId,
        indicatorId: c.indicator.indicatorId,
        sources: this.catalog.sources(option?.dataset.sourceIds ?? []),
      };
    }),
  );

  protected readonly rows = computed<StandoutRow[]>(() => {
    const artifact = this.artifact();
    if (!artifact) {
      return [];
    }
    const place = this.place();
    const file = this.file();
    const theme = this.theme();
    return placeStandouts(artifact, place.id).map((s) => {
      const { datasetId, indicatorId, period } = s.indicator;
      const option = this.catalog.indicatorOption({ datasetId, indicatorId });
      const indicator = option?.indicator;
      const own =
        file?.id === place.id ? placeFileValue(file, datasetId, indicatorId, period) : null;
      const direction = hasBetterSide(indicator) ? indicator?.direction : undefined;
      const cls = standoutClassOf(s.z, standoutClasses(direction));
      return {
        key: `${datasetId}/${indicatorId}`,
        datasetId,
        indicatorId,
        name: indicator?.name ?? indicatorId,
        period,
        periodText: formatPeriod(period),
        value: own?.value ?? null,
        valueText: own
          ? formatValue(own.value, indicator?.unit ?? '', indicator?.decimals ?? 0)
          : '–',
        flagCode: own?.flag ?? null,
        flag: own?.flag && option ? valueFlag(option.dataset, own.flag) : null,
        rank: rankText(s.rank, direction),
        expectedRank: rankText(s.expectedRank, direction),
        rankLabel: rankWording(direction).rankLabel,
        expectedLabel: rankWording(direction).expectedLabel,
        z: signedZ(s.z),
        side: standoutSideText(cls?.sense ?? 'neutral'),
        color: themedColor(cls?.color ?? '', theme),
        sources: this.catalog.sources(option?.dataset.sourceIds ?? []),
        open: standoutsLink(
          { datasetId, indicatorId },
          place.level,
          period,
          s.z > 0 ? 'above' : 'below',
        ),
      };
    });
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      const stop = whenVisible(this.host.nativeElement, () => this.wanted.set(true));
      this.destroyRef.onDestroy(stop);
    });
  }
}
