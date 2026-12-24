import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { placeValueAnchor } from '../../../shared/url/app-links';
import { PlaceViewsService } from '../views/place-views.service';
import { sourcesUsed } from './one-page';
import { PlaceWords, SaidOf } from './place-words';

/** A link from a sentence to what it sums up, on a tab of the same page. */
interface Lead {
  readonly text: string;
  readonly fragment: string;
  /** The tab, where the fragment alone does not tell it; the rest of the address stays. */
  readonly query: Params;
}

/**
 * "In short" on the Overview: the sentences of the printed summary, each with what it counts and links to what it sums up
 * (a figure's row, a written view), and their sources. Nothing where none can be said.
 */
@Component({
  selector: 'lx-place-in-short',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, SourceChipComponent],
  templateUrl: './place-in-short.component.html',
  styleUrl: './place-in-short.component.scss',
})
export class PlaceInShortComponent extends PlaceWords {
  private readonly placeViews = inject(PlaceViewsService);

  protected readonly sentences = computed(() =>
    this.said().map((s) => ({ text: s.text, note: s.note, leads: this.leads(s.of) })),
  );

  /** Each link is named after what it opens: the figure, or the view's title. */
  private leads(of: SaidOf): Lead[] {
    if ('view' in of) {
      return this.placeViews
        .of(this.file())
        .filter((v) => v.id === of.view)
        .map((v) => ({ text: v.title, fragment: v.anchor, query: { tab: v.tab } }));
    }
    return of.figures.flatMap((f) => {
      const indicator = this.catalog.indicatorOption(f.refs[0])?.indicator;
      return indicator
        ? [
            {
              text: f.label ?? indicator.name,
              // The page opens the tab that holds the figure (ADR-0118).
              fragment: placeValueAnchor(f.refs[0]),
              query: {},
            },
          ]
        : [];
    });
  }

  /** Of the years said only: a table of thirty years can have a source for each part of them. */
  protected readonly sources = computed(() => {
    const used = this.said().flatMap((s) => s.used);
    const sources = sourcesUsed(used, this.datasets(), (ids) => this.catalog.sources(ids));
    return this.catalog.sources(sources.map((s) => s.sourceId));
  });
}
