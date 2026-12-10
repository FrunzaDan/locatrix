import {
  afterNextRender,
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
import { MorphLinkDirective } from '../../../shared/ui/view-transition/view-transition.directives';

/** One card of the section. */
interface PlaceCard {
  readonly id: string;
  readonly name: string;
  readonly level: string;
  readonly parent: { readonly id: string; readonly name: string } | null;
  readonly changed: readonly ChangedDataset[];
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
  ],
  templateUrl: './my-places-section.component.html',
  styleUrl: './my-places-section.component.scss',
})
export class MyPlacesSectionComponent {
  private readonly myPlaces = inject(MyPlacesService);
  private readonly geography = inject(GeographyStore);
  private readonly catalog = inject(CatalogStore);
  private readonly freshness = inject(FreshnessStore);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly placeLink = placeLink;
  protected readonly datasetLink = datasetLink;

  protected readonly cards = computed<PlaceCard[]>(() => {
    const pins = this.myPlaces.places();
    const changelog = this.freshness.changelog();
    return pins.map((pin, i) => {
      const entity = this.geography.entity(pin.id);
      const parent = this.geography.entity(entity?.parentId);
      return {
        id: pin.id,
        name: entity?.name ?? pin.id,
        level: entity ? this.catalog.levelName(entity.level) : '',
        parent: parent ? { id: parent.id, name: parent.name } : null,
        changed: changedSince(changelog, pin.seen, entity?.level, (id) => this.catalog.dataset(id)),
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
      $localize`:Said after a card of My places was moved@@myPlaces.section.movedSaid:${cards[from].name}:name: moved to position ${to + 1}:position: of ${cards.length}:count:` +
        (this.said().endsWith('\u00a0') ? '' : '\u00a0'),
    );
    afterNextRender(
      () => {
        const card = this.document.querySelector(`[data-my-place="${id}"]`);
        const wanted = card?.querySelector<HTMLButtonElement>(`[data-move="${delta}"]`);
        const other = card?.querySelector<HTMLButtonElement>(`[data-move="${-delta}"]`);
        (wanted && !wanted.disabled ? wanted : other)?.focus();
      },
      { injector: this.injector },
    );
  }

  protected unpin(id: string): void {
    this.myPlaces.unpin(id);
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
