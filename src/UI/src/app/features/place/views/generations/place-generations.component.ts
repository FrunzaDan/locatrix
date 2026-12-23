import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { formatCompact, formatNumber } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceArtifact } from '../../../../interfaces/place';
import { flagLegend } from '../../../../shared/analytics/flags';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { PLACE_VIEW_ICONS, placeViewTitle } from '../place-views';
import { AgeChartComponent } from './age-chart.component';
import { ChildrenComingComponent } from './children-coming.component';
import {
  comparisonText,
  cutText,
  differenceText,
  endsEarlyText,
  generationOption,
  riseText,
} from './generation-texts';
import {
  ageFigures,
  childrenComing,
  comparison,
  defaultGeneration,
  generations,
  largestRise,
} from './generations';

/** The address's name for the generation picked: a five-year group ("1996-2000"), never one birth year. */
const BORN_PARAM = 'born';

/**
 * "Your generation here" (view `generations`, ADR-0104): how many people born in the same five years are registered in the
 * place at each year the age groups show them exactly; every age today beside an earlier year; the children born lately and
 * the year they reach the school age. The generation picked is kept in the address only.
 */
@Component({
  selector: 'lx-place-generations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AgeChartComponent, ChildrenComingComponent, IconComponent, SourceChipComponent],
  templateUrl: './place-generations.component.html',
  styleUrl: './place-generations.component.scss',
})
export class PlaceGenerationsComponent {
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly router = inject(Router);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);

  protected readonly title = placeViewTitle('generations');
  protected readonly icon = PLACE_VIEW_ICONS.generations;
  protected readonly format = formatNumber;

  protected readonly view = computed(() => this.content.view('generations'));
  protected readonly ages = computed(() => {
    const view = this.view();
    return view ? ageFigures(view, this.file(), this.catalog.datasets()) : null;
  });
  private readonly latest = computed(() => this.ages()?.years.at(-1) ?? 0);
  protected readonly coming = computed(() => {
    const view = this.view();
    return view ? childrenComing(view, this.file(), this.catalog.datasets()) : null;
  });

  private readonly all = computed(() => {
    const ages = this.ages();
    return ages ? generations(ages) : [];
  });
  protected readonly picked = computed(
    () =>
      this.all().find((g) => g.id === this.query()?.get(BORN_PARAM)) ??
      defaultGeneration(this.all()),
  );
  protected readonly options = computed(() =>
    this.all().map((g) => ({ id: g.id, text: generationOption(g, this.latest()) })),
  );
  protected readonly compared = computed(() => {
    const picked = this.picked();
    return picked ? comparison(picked) : null;
  });

  /** The answer in words; null when a count is too small to compare. */
  protected readonly sentence = computed(() => {
    const c = this.compared();
    return c && !c.small ? `${comparisonText(c, this.latest())} ${differenceText(c)}` : null;
  });
  protected readonly notes = computed(() => {
    const picked = this.picked();
    const ages = this.ages();
    if (!picked || !ages) {
      return [];
    }
    const openFrom = ages.bands.find((b) => b.to === null)?.from;
    const rise = largestRise(ages);
    return [
      ...(picked.endsEarly && openFrom !== undefined ? [endsEarlyText(picked, openFrom)] : []),
      ...(ages.cut ? [cutText(ages.cut)] : []),
      ...(rise ? [riseText(rise)] : []),
    ];
  });

  /** The line: a dot per year, its height the count from 0 to the highest. */
  protected readonly line = computed(() => {
    const points = this.picked()?.points ?? [];
    const top = Math.max(...points.map((p) => p.value), 1);
    return points.map((p, i) => ({
      ...p,
      x: ((i + 0.5) / points.length) * 100,
      y: (p.value / top) * 100,
      text: formatNumber(p.value),
      // Seven full numbers of a county do not fit side by side on a phone.
      short: p.value < 10_000 ? null : formatCompact(p.value, 1),
    }));
  });
  protected readonly path = computed(() =>
    this.line()
      .map((p) => `${p.x},${100 - p.y}`)
      .join(' '),
  );
  protected readonly flags = computed(() => flagLegend(this.line().map((p) => p.flag)));

  protected readonly ageSource = computed(() => this.sourceOf('age'));
  protected readonly birthSource = computed(() => this.sourceOf('births'));

  protected pick(event: Event): void {
    void this.router.navigate([], {
      queryParams: { [BORN_PARAM]: (event.target as HTMLSelectElement).value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private sourceOf(group: string) {
    const ref = this.view()?.figures.find((f) => f.group === group)?.refs[0];
    const dataset = this.catalog.datasets().find((d) => d.id === ref?.datasetId);
    return ref && dataset ? { ...ref, sources: this.catalog.sources(dataset.sourceIds) } : null;
  }
}
