import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { MyPlacesService } from '../../../core/stores/my-places.service';
import { PlaceStore } from '../../../core/stores/place-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { PlacePickerComponent } from '../../../shared/geography/place-picker/place-picker.component';
import { PlaceNames } from '../../../shared/geography/place-names';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { focusIfLost } from '../../../shared/ui/lost-focus';
import { PageHeaderComponent } from '../../../shared/ui/page-header/page-header.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { placeLink } from '../../../shared/url/app-links';
import { ClaimAnswerComponent } from './claim-answer.component';
import { claimAnchor, claimExamples, claimsOf } from './claims';

/**
 * "Check a claim" (`/claims?place=<id>&claim=<id>`, view `claims`, ADR-0104): the reader picks what is said about a place
 * from a list and sees the published figures that speak to it. The address holds the place and the open claim; a link to an
 * answer also carries `#claim-<id>`, so the page opens at it. README in this folder.
 */
@Component({
  selector: 'lx-claims-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ClaimAnswerComponent,
    IconComponent,
    PageHeaderComponent,
    PlacePickerComponent,
    RouterLink,
    ViewStateComponent,
  ],
  templateUrl: './claims-page.component.html',
  styleUrl: './claims-page.component.scss',
})
export class ClaimsPageComponent {
  /** `?place=`: the place's id. */
  readonly place = input<string>();
  /** `?claim=`: the open claim. */
  readonly claim = input<string>();

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly places = inject(PlaceStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly myPlaces = inject(MyPlacesService);
  private readonly placeNames = inject(PlaceNames);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly ready = computed(
    () =>
      !!this.catalog.catalog() && this.geography.entities().length > 0 && this.content.settled(),
  );
  protected readonly view = computed(() => this.content.view('claims'));
  protected readonly entity = computed(() =>
    this.geography.entity(this.geography.currentId(this.place())),
  );
  protected readonly unknown = computed(() => this.ready() && !!this.place() && !this.entity());
  protected readonly parent = computed(() => this.geography.entity(this.entity()?.parentId));
  protected readonly level = computed(() => this.catalog.levelName(this.entity()?.level));
  protected readonly levels = computed(() => this.catalog.country()?.places?.levels ?? []);

  // ── Before a place is chosen ──
  /** The reader's pinned places that have figures, in their order. */
  protected readonly pinned = computed(() =>
    this.myPlaces.places().flatMap((p) => {
      const entity = this.geography.entity(this.geography.currentId(p.id));
      return entity && this.levels().includes(entity.level)
        ? [{ id: entity.id, name: this.placeNames.name(entity.id) }]
        : [];
    }),
  );
  /** Without pinned places: a few of the country's own claims, so it is clear what can be checked. */
  protected readonly examples = computed(() => {
    const claims = claimExamples(this.view()).join(' · ');
    return claims
      ? $localize`:On the page of claims before a place is chosen; CLAIMS are a few of the sentences that can be checked@@placeClaims.start.examples:You can check, for example: ${claims}:claims:`
      : null;
  });
  /** A pinned place was followed, and its link is gone: on to the place's name. */
  protected opened(): void {
    const arrived = firstValueFrom(
      this.router.events.pipe(filter((e) => e instanceof NavigationEnd)),
    );
    void focusIfLost(
      arrived,
      () => this.host.querySelector<HTMLElement>('a.chosen'),
      this.injector,
    );
  }

  private readonly file = rxResource({
    params: () => {
      const entity = this.entity();
      return entity && { id: entity.id, level: entity.level };
    },
    stream: ({ params }) => this.places.place(params.level, params.id),
  });
  protected readonly data = computed(() => valueOf(this.file));
  protected readonly failed = computed(
    () =>
      !!this.catalog.error() ||
      !!this.geography.resource.error() ||
      !!this.content.resource.error() ||
      !!this.file.error() ||
      this.data() === null,
  );

  /** The claims by category, those no figure answers last. */
  protected readonly groups = computed(() => {
    const entity = this.entity();
    const claims = entity
      ? claimsOf(this.view(), entity, this.catalog.datasets(), this.catalog.categoryInfos())
      : [];
    return [...new Set(claims.map((c) => c.category))].map((category) => ({
      category,
      name: category
        ? this.catalog.categoryName(category)
        : $localize`:Heading of the claims no published figure can check@@placeClaims.page.unanswered:What no published figure answers`,
      icon: category ? categoryIcon(category) : ('hide_source' as const),
      claims: claims.filter((c) => c.category === category),
    }));
  });

  protected readonly pickerLabel = computed(() =>
    this.entity()
      ? $localize`:Label of the search field that changes the place whose claims are checked@@placeClaims.page.another:Another place`
      : $localize`:Label of the search field for the place whose claims are checked@@placeClaims.page.which:Which place is it about?`,
  );

  protected readonly placeLink = placeLink;
  protected readonly anchor = claimAnchor;

  /** Another place, the same claim. */
  protected choose(place: string): void {
    void this.go({ place });
  }

  /** Opens a claim, or closes the open one; the button pressed stays where it is when an answer above it closes. */
  protected toggle(id: string, event: Event): void {
    const button = event.currentTarget as HTMLElement;
    const top = button.getBoundingClientRect().top;
    void this.go({ claim: this.claim() === id ? null : id }, true).then(() =>
      afterNextRender(
        () => {
          const moved = button.getBoundingClientRect().top - top;
          if (moved !== 0) {
            this.document.defaultView?.scrollBy(0, moved);
          }
        },
        { injector: this.injector },
      ),
    );
  }

  private go(queryParams: Record<string, string | null>, replaceUrl = false): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }
}
