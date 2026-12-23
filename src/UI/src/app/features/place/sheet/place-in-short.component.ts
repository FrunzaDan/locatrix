import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { sourcesUsed } from './one-page';
import { PlaceWords } from './place-words';

/**
 * "In short" on the Overview: the sentences of the printed summary, each with what it counts, and their sources. Nothing
 * where none can be said.
 */
@Component({
  selector: 'lx-place-in-short',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, SourceChipComponent],
  templateUrl: './place-in-short.component.html',
  styleUrl: './place-in-short.component.scss',
})
export class PlaceInShortComponent extends PlaceWords {
  /** Of the years said only: a table of thirty years can have a source for each part of them. */
  protected readonly sources = computed(() => {
    const used = this.said().flatMap((s) => s.used);
    const sources = sourcesUsed(used, this.datasets(), (ids) => this.catalog.sources(ids));
    return this.catalog.sources(sources.map((s) => s.sourceId));
  });
}
