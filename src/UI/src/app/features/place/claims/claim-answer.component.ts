import { Clipboard } from '@angular/cdk/clipboard';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { topLevelCategory } from '../../../core/stores/category-tree';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { WrittenView } from '../../../core/stores/country-content';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { rankedValuesAt } from '../../../shared/analytics/coverage-gaps';
import { flagLegend } from '../../../shared/analytics/flags';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { countUnit } from '../../../shared/analytics/small-groups';
import { withParent } from '../../../shared/geography/place-names';
import { isRanked } from '../../../shared/indicators/indicator-traits';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../../shared/ui/value-flag/value-flag.component';
import { placeLink } from '../../../shared/url/app-links';
import { pageUrl } from '../../../shared/url/embed';
import { tabQuery } from '../place-tabs';
import { claimAnswer, ClaimRow } from './claim-answer';
import { copiedText, leadText } from './claim-texts';
import { Claim, claimAnchor, Peers, peersNeed, textFor, valuesOf } from './claims';

/** How long "Copied." stays on the button, as on "Copy link" (not imported: that button would come along with it). */
const COPIED_MS = 2000;

/** The answer to one claim about the place: the figures in words and in a table, what they count, a line to copy. */
@Component({
  selector: 'lx-claim-answer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MatButton,
    RouterLink,
    ScrollHintDirective,
    SourceChipComponent,
    ValueFlagComponent,
  ],
  templateUrl: './claim-answer.component.html',
  styleUrl: './claim-answer.component.scss',
})
export class ClaimAnswerComponent {
  readonly claim = input.required<Claim>();
  readonly view = input.required<WrittenView>();
  readonly place = input.required<GeoEntity>();
  readonly file = input.required<PlaceArtifact>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly document = inject(DOCUMENT);
  private readonly clipboard = inject(Clipboard);
  private readonly injector = inject(Injector);

  /** The places the claim compares this one with: the same parent, the same level. */
  private readonly siblings = computed(() => {
    const { level, parentId } = this.place();
    return this.geography
      .entities()
      .filter((e) => e.level === level && e.parentId === parentId)
      .map((e) => e.id);
  });
  /** The one year of the one dataset a rank needs, asked for only when such a claim is opened. */
  private readonly need = computed(() => {
    const claim = this.claim();
    const need = peersNeed(claim, valuesOf(claim.figure, this.file(), this.catalog.datasets()));
    return need && isRanked(this.catalog.indicatorOption(need)?.indicator) ? need : null;
  });
  private readonly year = rxResource({
    params: () => this.need() ?? undefined,
    stream: ({ params }) =>
      this.observations
        .years(params.datasetId, [params.period])
        .pipe(map((index) => ({ index, period: params.period, ref: params }))),
  });
  protected readonly loading = this.year.isLoading;
  protected readonly failed = computed(() => !!this.year.error());
  private readonly peers = computed<Peers | null>(() => {
    const year = valueOf(this.year);
    const option = year && this.catalog.indicatorOption(year.ref);
    const ids = this.siblings();
    return year && option
      ? {
          values: rankedValuesAt(year.index, option, year.period, new Set(ids)),
          total: ids.length,
        }
      : null;
  });

  protected readonly answer = computed(() =>
    claimAnswer(this.claim(), {
      place: this.place(),
      file: this.file(),
      datasets: this.catalog.datasets(),
      country: this.geography.country()?.name ?? '',
      among: this.view().text(`among-${this.place().level}`),
      peers: this.peers(),
      name: (id) => this.geography.name(id),
      countUnit: (indicator) => countUnit(this.catalog, indicator),
    }),
  );
  protected readonly lead = computed(() => {
    const { lead } = this.answer();
    return lead ? leadText(lead) : null;
  });
  protected readonly cannot = computed(() => textFor(this.claim().figure, 'cannot', this.place()));
  protected readonly flags = computed(() => flagLegend(this.answer().rows.map((r) => r.flag)));

  /** The datasets the figures come from, each with what it counts. */
  protected readonly sources = computed(() => {
    const { figure, companions } = this.claim();
    const shown = this.answer().rows.map((r) => r.ref.datasetId);
    const refs = [figure, ...companions].map((f) => f.refs[0]);
    return refs
      .filter((ref, i) => refs.findIndex((r) => r.datasetId === ref.datasetId) === i)
      .filter((ref, i) => i === 0 || shown.includes(ref.datasetId))
      .flatMap((ref) => {
        const dataset = this.catalog.dataset(ref.datasetId);
        return dataset
          ? [
              {
                ...ref,
                sources: this.catalog.sources(dataset.sourceIds),
                counts: textFor(this.view(), ref.datasetId, this.place()),
              },
            ]
          : [];
      });
  });

  protected readonly placeLink = placeLink;
  /** The tab of the place's page that has the figure's series and rank. */
  protected tabOf(row: ClaimRow): string | null {
    const category = this.catalog.dataset(row.ref.datasetId)?.category;
    return category ? tabQuery(topLevelCategory(category, this.catalog.categoryInfos())) : null;
  }

  protected readonly copied = signal(false);
  /** The line, shown to be copied by hand when the browser refuses. */
  protected readonly byHand = signal<string | null>(null);
  protected readonly said = signal('');
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  /** The figures with their warnings, the source and the address of this very answer, on one line. */
  protected copy(): void {
    const { id, parentId, name } = this.place();
    const claim = this.claim();
    const parent = parentId === this.geography.country()?.id ? undefined : parentId;
    const query = new URLSearchParams({ place: id, claim: claim.id }).toString();
    const line = copiedText(
      withParent(name, parent && this.geography.name(parent)),
      [
        ...(claim.op === 'none' ? [this.cannot() ?? ''] : []),
        ...this.answer().sentences,
        ...this.answer().notes,
      ]
        .filter(Boolean)
        .join(' '),
      claim.figure.text('by') || this.view().text('by'),
      `${pageUrl(this.document.baseURI, 'claims', query)}#${claimAnchor(claim.id)}`,
    );
    const done = this.clipboard.copy(line);
    this.copied.set(done);
    this.byHand.set(done ? null : line);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.copied.set(false);
      this.said.set('');
    }, COPIED_MS);
    this.said.set(
      done
        ? $localize`:Said after the figures of a claim were copied@@placeClaims.copy.done:Copied.`
        : $localize`:Said when the browser refused to copy the figures of a claim@@placeClaims.copy.failed:The browser did not allow copying. Copy the text by hand.`,
    );
    if (!done) {
      afterNextRender(() => this.field()?.nativeElement.select(), { injector: this.injector });
    }
  }
}
