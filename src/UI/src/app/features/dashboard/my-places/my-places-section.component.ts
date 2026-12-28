import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton, MatIconButton } from '@angular/material/button';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { FreshnessStore } from '../../../core/stores/freshness-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { MyPlacesService } from '../../../core/stores/my-places.service';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { datasetLink, placeLink } from '../../../shared/url/app-links';
import { ChangedDataset, changedSince } from './my-places-changes';
import { formatNumber } from '../../../core/i18n/format';
import { focusAfterRender } from '../focus-after';
import { MorphLinkDirective } from '../../../shared/ui/view-transition/view-transition.directives';
import { PlaceNames } from '../../../shared/geography/place-names';
import { PLACES_FAILED, PLACES_LOADING } from '../../../shared/geography/place-search';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';

/** The changed datasets a card names before "and N more": a data build changes hundreds. */
const CHANGED_SHOWN = 3;

/** One card of the section. */
interface PlaceCard {
  /** The id it is pinned under. */
  readonly id: string;
  /** Its id now, when that was a former one (ADR-0023). */
  readonly placeId: string;
  readonly name: string;
  /** Its name where the parent is not beside it: with the parent when another place has the same name. */
  readonly label: string;
  readonly level: string;
  readonly parent: { readonly id: string; readonly name: string } | null;
  /** The changed datasets listed now: the first few, or all of them once the reader asked. */
  readonly changed: readonly ChangedDataset[];
  /** How many the first few leave out; 0: all of them are always listed. */
  readonly more: number;
  readonly expanded: boolean;
  readonly first: boolean;
  readonly last: boolean;
}

/**
 * "My places" on the dashboard: the places the reader pinned (kept in this browser only), each a card with its level
 * and parent, a dot with words when datasets changed since the reader last opened the place, and buttons to move or
 * unpin it. Without pins, a one-line hint on how to pin. The changelog is fetched only when something is pinned.
 */
@Component({
  selector: 'lx-my-places-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MorphLinkDirective,
    RouterLink,
    MatButton,
    MatIconButton,
    IconComponent,
    PlacePreviewDirective,
    ViewStateComponent,
  ],
  templateUrl: './my-places-section.component.html',
  styleUrl: './my-places-section.component.scss',
})
export class MyPlacesSectionComponent {
  private readonly myPlaces = inject(MyPlacesService);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly catalog = inject(CatalogStore);
  private readonly freshness = inject(FreshnessStore);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly placeLink = placeLink;
  protected readonly datasetLink = datasetLink;

  /** The cards that list every changed dataset. */
  private readonly expanded = signal<ReadonlySet<string>>(new Set());

  /** The list of places is here: without it a card could only say an id. */
  protected readonly ready = this.geography.ready;
  protected readonly failed = this.geography.failed;
  protected readonly loadingText = PLACES_LOADING;
  protected readonly failedText = PLACES_FAILED;

  protected readonly cards = computed<PlaceCard[]>(() => {
    const pins = this.myPlaces.places();
    const changelog = this.freshness.changelog();
    return pins.map((pin, i) => {
      const placeId = this.geography.currentId(pin.id);
      const entity = this.geography.entity(placeId);
      const parent = this.geography.entity(entity?.parentId);
      const changed = changedSince(changelog, pin.seen, entity?.level, (id) =>
        this.catalog.dataset(id),
      );
      const expanded = this.expanded().has(pin.id);
      return {
        id: pin.id,
        placeId,
        name: entity?.name ?? pin.id,
        label: this.placeNames.name(placeId),
        level: entity ? this.catalog.levelName(entity.level) : '',
        parent: parent ? { id: parent.id, name: parent.name } : null,
        changed: expanded ? changed : changed.slice(0, CHANGED_SHOWN),
        more: Math.max(0, changed.length - CHANGED_SHOWN),
        expanded,
        first: i === 0,
        last: i === pins.length - 1,
      };
    });
  });

  /** What the live region says after a move ("North moved to position 2 of 3"). */
  protected readonly said = signal('');

  constructor() {
    // Fetched once, and only for a reader who pinned something.
    effect(() => {
      if (this.myPlaces.places().length > 0) {
        this.freshness.loadChangelog();
      }
    });
  }

  /**
   * Moves a card one place; the DOM node moves, which drops keyboard focus in some browsers, so the same button (or,
   * at the end of the list where it is disabled, the other one) gets it back.
   */
  protected move(id: string, delta: -1 | 1): void {
    const cards = this.cards();
    const from = cards.findIndex((c) => c.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= cards.length) {
      return;
    }
    this.myPlaces.move(id, delta);
    this.said.set(
      $localize`:Said after a card of My places was moved@@myPlaces.section.movedSaid:${cards[from].label}:name: moved to position ${to + 1}:position: of ${cards.length}:count:` +
        (this.said().endsWith('\u00a0') ? '' : '\u00a0'),
    );
    focusAfterRender(this.injector, this.document, () => {
      const card = this.document.querySelector(`[data-my-place="${id}"]`);
      const wanted = card?.querySelector<HTMLButtonElement>(`[data-move="${delta}"]`);
      const other = card?.querySelector<HTMLButtonElement>(`[data-move="${-delta}"]`);
      return wanted && !wanted.disabled ? wanted : other;
    });
  }

  /** Unpins; the focus goes to the card that takes its place, or to the section's heading. */
  protected unpin(id: string): void {
    const ids = this.cards().map((c) => c.id);
    const at = ids.indexOf(id);
    const next = ids[at + 1] ?? ids[at - 1];
    this.myPlaces.unpin(id);
    focusAfterRender(this.injector, this.document, () =>
      next
        ? this.document.querySelector<HTMLElement>(`[data-my-place="${next}"] .unpin`)
        : this.document.getElementById('my-places-heading'),
    );
  }

  /** Lists every changed dataset of a card, or only the first few again. */
  protected toggleChanged(id: string): void {
    this.expanded.update((all) => {
      const next = new Set(all);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  /** "and 244 more" (a number without a noun: one form in every language). */
  protected moreText(count: number): string {
    return $localize`:Button after the first changed datasets of a pinned place, shows the rest; the placeholder is a number@@myPlaces.section.more:and ${formatNumber(count)}:count: more`;
  }

  protected upLabel(name: string): string {
    return $localize`:Accessible name of the button that moves a pinned place up@@myPlaces.section.moveUp:Move ${name}:name: up`;
  }

  protected downLabel(name: string): string {
    return $localize`:Accessible name of the button that moves a pinned place down@@myPlaces.section.moveDown:Move ${name}:name: down`;
  }

  /**
   * Opens the search palette the way a reader's Ctrl+K does (the shell listens on the window; a page never imports the
   * shell, ADR-0062).
   */
  protected openSearch(): void {
    this.document.defaultView?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }),
    );
  }
}
