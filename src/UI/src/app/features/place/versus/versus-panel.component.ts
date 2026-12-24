import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { PlaceStore } from '../../../core/stores/place-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { GeoEntity } from '../../../interfaces/geography';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { compareLink, comparePlacesLink, placeLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { fingerprint, NamedFigure } from '../overview/place-overview';
import { PlaceViewContext } from '../place-row-view';
import { placeSections } from '../place-sections';
import { SectionView } from '../place-page.views';
import { VERSUS_TAB } from '../place-tabs';
import { analyticsIndicator, versusCategories, versusFingerprint, VersusTarget } from './versus';
import { sectionViews } from './versus-sections';
import { VersusFingerprintComponent } from './versus-fingerprint/versus-fingerprint.component';
import { VersusPickerComponent } from './versus-picker/versus-picker.component';
import { VersusValuesComponent } from './versus-values/versus-values.component';
import { PlaceNames } from '../../../shared/geography/place-names';

/** One place's header: its name, level and parent. */
interface PlaceHead {
  readonly id: string;
  readonly name: string;
  /** Its name where the parent is not beside it: with the parent when another place has the same name. */
  readonly label: string;
  readonly level: string;
  readonly parent: { readonly id: string; readonly name: string } | null;
}

/**
 * The place page's side-by-side tab (UX wave 4, `?vs=<id>`): the page's place (A) and another place of its level (B),
 * each named with its level and parent, a swap, "Compare in Analytics", the two fingerprints on the same lanes and
 * per category the key values of both (`versus.ts`). B's file loads through `PlaceStore` once the tab is first shown;
 * its rows are built with the page's own helpers. An address naming no place, the place itself or another level
 * says so and offers a picker.
 */
@Component({
  selector: 'lx-place-versus',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    MatButton,
    NgTemplateOutlet,
    PlacePreviewDirective,
    RouterLink,
    VersusFingerprintComponent,
    VersusPickerComponent,
    VersusValuesComponent,
    ViewStateComponent,
  ],
  templateUrl: './versus-panel.component.html',
  styleUrl: './versus-panel.component.scss',
})
export class VersusPanelComponent {
  /** The page's place (A). */
  readonly place = input.required<GeoEntity>();
  /** What the address's `vs` names. */
  readonly target = input.required<VersusTarget>();
  /** The page's sections, already built (A's rows). */
  readonly sections = input.required<readonly SectionView[]>();
  /** The figures the country's content wants on their category (view `key-values`). */
  readonly named = input<readonly NamedFigure[]>([]);
  /** The tab is shown: the other place's file loads the first time it is. */
  readonly active = input(false);

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly placeStore = inject(PlaceStore);

  private readonly wanted = signal(false);
  private readonly watchActive = effect(() => {
    if (this.active()) {
      this.wanted.set(true);
    }
  });

  /** B when the address names a place that can stand beside A. */
  protected readonly other = computed(() => {
    const t = this.target();
    return t.kind === 'ok' ? t.other : null;
  });
  protected readonly otherIds = computed(() => {
    const o = this.other();
    return o ? [o.id] : [];
  });

  private readonly file = rxResource({
    params: () => {
      const o = this.other();
      return o && this.wanted() ? { level: o.level, id: o.id } : undefined;
    },
    stream: ({ params }) => this.placeStore.place(params.level, params.id),
  });
  private readonly otherFile = computed(() => valueOf(this.file));
  protected readonly loading = this.file.isLoading;
  protected readonly failed = computed(() => !!this.file.error() || this.otherFile() === null);

  protected readonly levelNoun = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.place().level)),
  );
  private readonly context: PlaceViewContext = {
    catalog: this.catalog,
    entity: computed(() => this.other() ?? undefined),
    level: computed(() => this.other()?.level),
    levelNoun: this.levelNoun,
    place: this.otherFile,
    isCountry: computed(() => this.other()?.id === this.geography.country()?.id),
    countryName: computed(() => this.geography.country()?.name ?? ''),
  };

  /** B's sections, as the page builds A's (its own values only: no ancestor's). */
  private readonly otherSections = computed<SectionView[]>(() => {
    const file = this.otherFile();
    const o = this.other();
    if (!file || !o) {
      return [];
    }
    const sections = placeSections({
      file,
      level: o.level,
      datasets: this.catalog.datasets(),
      categories: this.catalog.catalog()?.categories ?? [],
    });
    return sectionViews(this.catalog, this.context, sections);
  });
  private readonly order = computed(() =>
    (this.catalog.catalog()?.categories ?? []).map((c) => c.id),
  );

  protected readonly categories = computed(() =>
    this.otherFile()
      ? versusCategories(
          this.sections(),
          this.otherSections(),
          this.order(),
          new Date().getFullYear(),
          this.named(),
        )
      : [],
  );
  protected readonly fingerprints = computed(() =>
    this.otherFile()
      ? versusFingerprint(
          fingerprint(this.sections()),
          fingerprint(this.otherSections()),
          this.order(),
        )
      : [],
  );

  protected readonly headA = computed(() => this.head(this.place()));
  protected readonly headB = computed(() => {
    const o = this.other();
    return o ? this.head(o) : null;
  });
  protected readonly levelNounOne = computed(() =>
    lowerFirst(this.catalog.levelName(this.place().level)),
  );

  /** Analytics → Compare with both places, on the first key value both have. */
  protected readonly analytics = computed(() => {
    const ref = analyticsIndicator(this.categories());
    const o = this.other();
    return ref && o ? compareLink(ref, [this.place().id, o.id]) : null;
  });
  /** The Compare page with both places, where a third can be added. */
  protected readonly comparePage = computed(() => {
    const o = this.other();
    return o ? comparePlacesLink([this.place().id, o.id]) : null;
  });
  /** B's page with A beside it. */
  protected readonly swapLink = computed(() => {
    const o = this.other();
    return o
      ? { commands: placeLink(o.id).commands, query: { tab: VERSUS_TAB, vs: this.place().id } }
      : null;
  });
  protected readonly swapLabel = computed(() => {
    const o = this.other();
    const a = this.placeNames.name(this.place().id);
    const b = o ? this.placeNames.name(o.id) : '';
    return $localize`:Accessible name of the button that swaps the two places shown side by side, starting with the button's text; A is the page's place, B the other@@placeVersus.panel.swapLabel:Swap: open ${b}:placeB:’s page with ${a}:placeA: beside it`;
  });
  protected readonly closeLabel = $localize`:Accessible name of the button that closes the side-by-side tab of a place's page@@placeVersus.panel.close:Close side by side`;
  protected readonly closeQuery = { vs: null, tab: null };
  protected readonly placeLink = placeLink;

  /** Why the address's `vs` is not shown beside the place; null when it is. */
  protected readonly refusal = computed(() => {
    const t = this.target();
    const level = this.levelNounOne();
    switch (t.kind) {
      case 'unknown': {
        const id = t.id;
        return $localize`:The address names no known place to show beside this one; ID is what it names@@placeVersus.panel.unknown:“${id}:id:” is not one of the published places. Pick a place of the same level to show beside this one.`;
      }
      case 'self':
        return $localize`:The address names the page's own place to show beside it@@placeVersus.panel.self:That is this place itself. Pick another place of the same level to show beside it.`;
      case 'level': {
        const name = this.placeNames.name(t.other.id);
        const otherLevel = lowerFirst(this.catalog.levelName(t.other.level));
        return $localize`:The address names a place of another level, which is refused; NAME is that place, OTHER its level, LEVEL the page's level@@placeVersus.panel.level:${name}:name: is a ${otherLevel}:other:, not a ${level}:level:: only places of the same level are shown side by side. Pick one below.`;
      }
      default:
        return null;
    }
  });

  private head(e: GeoEntity): PlaceHead {
    const parent = this.geography.entity(e.parentId);
    return {
      id: e.id,
      name: e.name,
      label: this.placeNames.name(e.id),
      level: this.catalog.levelName(e.level),
      parent: parent ? { id: parent.id, name: parent.name } : null,
    };
  }
}
