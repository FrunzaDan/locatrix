import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { GeoEntity } from '../../../interfaces/geography';
import { PeersArtifact } from '../../../interfaces/peers';
import { PlaceArtifact } from '../../../interfaces/place';
import {
  alikeQuery,
  hasTrait,
  keptTraits,
  MIN_TRAITS,
  peerFinder,
  SIMILAR_VIEW,
} from '../../../shared/analytics/peers';
import { downloadCsv, slug } from '../../../shared/export/export';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { ALIKE_PARAM } from '../../../shared/url/app-links';
import { PlaceTwinsComponent } from '../twins/place-twins.component';
import { PeerListComponent } from './peer-list.component';
import { PeerMeasuresComponent } from './peer-measures.component';
import { checkTexts, measureRow, outsideTexts, peerFigures, valueText } from './similar';
import { SIMILAR_CSV_HEADER, similarCsvNotes, similarCsvRows } from './similar-csv';

const NO_VALUE = $localize`:On the Similar places tab, in the place of a number the source does not give@@similar.noValue:no value`;

/**
 * "Similar places" (ADR-0147): the 20 places of the level most like this one by the traits the reader keeps (`?alike=`), and where
 * the place stands among them on the measures of the written view `similar-places`. The build publishes the values
 * (`peers/<CC>/<level>.json`, read when the tab opens); the places are found here. A finding, not a verdict: no score, no better
 * or worse, no colour that judges. Under it "Places that started alike" (ADR-0066), which asks who was alike years ago.
 */
@Component({
  selector: 'lx-place-similar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MatButton,
    PeerListComponent,
    PeerMeasuresComponent,
    PlaceTwinsComponent,
    SourceChipComponent,
    ViewStateComponent,
  ],
  templateUrl: './place-similar.component.html',
  styleUrl: './place-similar.component.scss',
})
export class PlaceSimilarComponent {
  readonly place = input.required<GeoEntity>();
  /** The place's own file, for the paths of the places that started alike. */
  readonly file = input<PlaceArtifact | null | undefined>(null);
  /** A link asks for the places that started alike (`?twins`). */
  readonly twins = input(false);

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);

  private readonly view = computed(() => this.content.view(SIMILAR_VIEW));
  private readonly level = computed(() => this.place().level);
  private readonly peersFile = rxResource({
    params: () => this.level(),
    stream: ({ params }) => this.dataSource.peers(this.config.defaultCountry, params),
  });
  protected readonly loading = this.peersFile.isLoading;
  private readonly peers = computed<PeersArtifact | undefined>(() => valueOf(this.peersFile));

  protected readonly traits = computed(() => this.figures(this.peers()?.traits));
  private readonly measures = computed(() => this.figures(this.peers()?.measures));
  private readonly checks = computed(() => this.figures(this.peers()?.checks));
  /** The file has loaded and has something to compare. */
  protected readonly ready = computed(() => this.traits().length >= MIN_TRAITS);

  protected readonly alike = computed(() => this.query()?.get(ALIKE_PARAM) ?? null);
  private readonly kept = computed(() => keptTraits(this.traits(), this.alike()));
  protected readonly keptIds = computed(() => new Set(this.kept().map((t) => t.id)));
  /** No other trait can be left out. */
  protected readonly fewest = computed(() => this.kept().length <= MIN_TRAITS);

  /** The place's position in the file's list. */
  private readonly own = computed(() => this.peers()?.places.indexOf(this.place().id) ?? -1);
  protected readonly toggles = computed(() =>
    this.traits().map((figure) => ({
      figure,
      value: valueText(figure, this.own()) ?? NO_VALUE,
      on: this.keptIds().has(figure.id),
    })),
  );

  private readonly finder = computed(() => {
    const file = this.peers();
    return file && this.ready() ? peerFinder(file, this.kept()) : null;
  });
  protected readonly nearest = computed(() => this.finder()?.(this.place().id) ?? null);
  /** Why nothing is compared: the kept traits the place has no value for. */
  protected readonly lacking = computed(() =>
    this.kept()
      .filter((t) => !hasTrait(t, this.own()))
      .map((t) => t.label)
      .join('; '),
  );

  protected readonly outside = computed(() =>
    outsideTexts(this.kept(), this.own(), this.nearest()?.at ?? []),
  );
  /** Which traits count now, once some are left out: the view's sentence is about all of them. */
  private readonly keptText = computed(() => {
    const kept = this.kept();
    if (kept.length === this.traits().length) {
      return '';
    }
    const names = kept.map((t) => t.label).join('; ');
    return $localize`:Under the traits on the Similar places tab once the reader has left some out; TRAITS is a list of the names of those still on@@similar.status.kept:Compared now only by: ${names}:traits:.`;
  });
  private readonly foundText = computed(() => {
    const nearest = this.nearest();
    if (!nearest) {
      return '';
    }
    const count = formatNumber(nearest.at.length);
    const compared = formatNumber(nearest.compared);
    return $localize`:Under the traits on the Similar places tab; COUNT is how many similar places are listed, COMPARED the number they were chosen from@@similar.status.found:The ${count}:count: most alike, out of ${compared}:compared:.`;
  });
  protected readonly status = computed(() => `${this.keptText()} ${this.foundText()}`.trim());

  protected readonly rows = computed(() => {
    const at = this.nearest()?.at;
    return at ? this.measures().map((m) => measureRow(m, this.own(), at)) : [];
  });
  protected readonly checkNotes = computed(() => checkTexts(this.checks(), this.own()));
  /** This place, then the ones like it, nearest first. */
  protected readonly places = computed(() => {
    const file = this.peers();
    const nearest = this.nearest();
    return file && nearest
      ? [this.own(), ...nearest.at].map((at) => {
          const id = file.places[at];
          const parentId = this.geography.entity(id)?.parentId;
          return {
            at,
            id,
            name: this.geography.name(id),
            parent: this.geography.entity(parentId)?.name ?? '',
          };
        })
      : [];
  });

  protected readonly traitSources = computed(() =>
    this.catalog.sources([...new Set(this.traits().flatMap((t) => t.dataset.sourceIds))]),
  );

  protected words(key: string): string {
    return this.view()?.text(key) ?? '';
  }

  protected toggle(id: string): void {
    const kept = new Set(this.keptIds());
    if (!kept.delete(id)) {
      kept.add(id);
    }
    if (kept.size < MIN_TRAITS) {
      return;
    }
    void this.router.navigate([], {
      queryParams: { [ALIKE_PARAM]: alikeQuery(this.traits(), kept) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected exportCsv(): void {
    const { name, id } = this.place();
    downloadCsv(
      `${slug(name)}-${slug(id)}-similar.csv`,
      SIMILAR_CSV_HEADER,
      similarCsvRows(this.places(), this.traits(), this.keptIds(), this.measures()),
      similarCsvNotes(
        [...this.traits(), ...this.measures()],
        this.kept(),
        this.level(),
        this.catalog,
        this.config.appName,
      ),
    );
  }

  private figures(series: PeersArtifact['checks']) {
    return peerFigures(series ?? [], this.view(), this.catalog.datasets());
  }
}
