import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { formatNumber } from '../../../core/i18n/format';
import { joinPlaceNames, PlaceNames } from '../../../shared/geography/place-names';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { AppLink, comparePlacesLink, similarPlacesLink } from '../../../shared/url/app-links';
import { PeerFigure, valueText } from './similar';
import { CsvPlace } from './similar-csv';

/** The Compare page takes three places: this one and two others. */
const TICKED_AT_MOST = 2;

/**
 * The places most like one (ADR-0147), nearest first under the place itself, with their value of every trait. Each opens its own
 * page at the places like it; up to two can be ticked to open them beside this place on the Compare page.
 */
@Component({
  selector: 'lx-peer-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton, PlacePreviewDirective, RouterLink, ScrollHintDirective],
  templateUrl: './peer-list.component.html',
  styleUrl: './peer-list.component.scss',
})
export class PeerListComponent {
  /** The page's place first, then the ones like it, nearest first. */
  readonly places = input.required<readonly CsvPlace[]>();
  readonly traits = input.required<readonly PeerFigure[]>();
  readonly kept = input.required<ReadonlySet<string>>();
  /** The address's `alike`, so the other place is compared by the same traits. */
  readonly alike = input<string | null>(null);

  private readonly placeNames = inject(PlaceNames);

  protected readonly rows = computed(() =>
    this.places().map((p, i) => ({
      ...p,
      self: i === 0,
      cells: this.traits().map((t) => valueText(t, p.at)),
    })),
  );

  /** The places ticked, in the order they were; one no longer listed is dropped, all of them on another place's page. */
  protected readonly ticked = linkedSignal<readonly CsvPlace[], readonly string[]>({
    source: this.places,
    computation: (places, previous) =>
      previous?.source[0]?.id === places[0]?.id
        ? (previous?.value ?? []).filter((id) => places.some((p) => p.id === id))
        : [],
  });
  protected readonly full = computed(() => this.ticked().length >= TICKED_AT_MOST);
  protected readonly compare = computed(() =>
    comparePlacesLink([this.places()[0].id, ...this.ticked()]),
  );
  protected readonly status = computed(() => {
    const most = formatNumber(TICKED_AT_MOST);
    const names = joinPlaceNames(this.ticked().map((id) => this.placeNames.name(id)));
    if (this.ticked().length === 0) {
      return $localize`:Over the table of similar places, before any is ticked; MOST is the number 2@@similar.tick.none:To see all their values side by side, tick up to ${most}:most: places.`;
    }
    return this.full()
      ? $localize`:Over the table of similar places, as many ticked as fit beside this place; NAMES is a list of places@@similar.tick.full:Ticked: ${names}:names:. No more fit side by side; untick one to choose another.`
      : $localize`:Over the table of similar places, one ticked; NAMES is the place@@similar.tick.one:Ticked: ${names}:names:. You can tick one more.`;
  });

  protected link(id: string): AppLink {
    return similarPlacesLink(id, this.alike());
  }

  protected tickLabel(id: string): string {
    const name = this.placeNames.name(id);
    return $localize`:Accessible name of the box beside a similar place that takes it to the Compare page; NAME is the place@@similar.tick.label:Tick ${name}:name: to compare it`;
  }

  /** Ticks or unticks a place; a third is refused, and the sentence over the table says why. */
  protected tick(id: string, event: Event): void {
    if (this.ticked().includes(id)) {
      this.ticked.update((ids) => ids.filter((x) => x !== id));
    } else if (this.full()) {
      event.preventDefault();
    } else {
      this.ticked.update((ids) => [...ids, id]);
    }
  }
}
