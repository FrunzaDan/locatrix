import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { SourceInfo } from '../../../interfaces/catalog';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { AppLink, placeLink } from '../../../shared/url/app-links';
import { PeerStripComponent } from './peer-strip.component';
import { MeasureRow } from './similar';

/**
 * The measures on which a place stands beside the places like it (ADR-0147): its value with unit and years, the strip of the
 * others, where it stands among them in words, what the figure counts and its source. The name opens the figure's own row.
 */
@Component({
  selector: 'lx-peer-measures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PeerStripComponent, RouterLink, SourceChipComponent],
  templateUrl: './peer-measures.component.html',
  styleUrl: './peer-measures.component.scss',
})
export class PeerMeasuresComponent {
  readonly placeId = input.required<string>();
  readonly rows = input.required<readonly MeasureRow[]>();

  private readonly catalog = inject(CatalogStore);

  protected link(row: MeasureRow): AppLink {
    return placeLink(this.placeId(), row.figure.ref);
  }

  protected sources(row: MeasureRow): SourceInfo[] {
    return this.catalog.sources(row.figure.dataset.sourceIds);
  }
}
