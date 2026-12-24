import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { SourceInfo } from '../../../../interfaces/catalog';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../../../shared/ui/value-flag/value-flag.component';
import { PopulationWhoComponent } from '../../overview/population-who.component';
import { RowView } from '../../place-dataset.component';
import { tabQuery } from '../../place-tabs';
import { findingText, VersusCategory, VersusPair } from '../versus';

/** A mark's place on the track, 0–100 % of its width; null without a position among peers. */
function left(meter: number | null | undefined): string | null {
  return meter === null || meter === undefined ? null : `${Math.round(meter * 1000) / 10}%`;
}

/** One category as drawn: its pairs with their words, and its sources. */
interface CategoryView {
  readonly category: VersusCategory;
  readonly pairs: readonly {
    readonly pair: VersusPair;
    readonly words: string | null;
    /** Where each place's mark sits on the track (`left`), null when it is not ranked. */
    readonly marks: { readonly a: string | null; readonly b: string | null };
  }[];
  readonly sources: readonly SourceInfo[];
}

/**
 * The side-by-side tab's key values by category: per value, both places' published values and periods, one rank track
 * with a mark for each (A and B, in two neutral tokens, never a verdict colour), each value's comparison with its
 * reference (verdict colours only through the page's tone classes, and only when the indicator cites a better side),
 * and in words which is higher and which ranks better. The track is drawn for the eye; the words say the same.
 */
@Component({
  selector: 'lx-versus-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    NgTemplateOutlet,
    PopulationWhoComponent,
    RouterLink,
    SourceChipComponent,
    ValueFlagComponent,
  ],
  templateUrl: './versus-values.component.html',
  styleUrl: './versus-values.component.scss',
})
export class VersusValuesComponent {
  readonly categories = input.required<readonly VersusCategory[]>();
  /** The page's place's name (A). */
  readonly nameA = input.required<string>();
  /** The other place's name (B). */
  readonly nameB = input.required<string>();

  private readonly catalog = inject(CatalogStore);
  protected readonly tabQuery = tabQuery;

  protected readonly views = computed<CategoryView[]>(() => {
    const a = this.nameA();
    const b = this.nameB();
    return this.categories().map((category) => ({
      category,
      pairs: category.pairs.map((pair) => ({
        pair,
        words: pair.finding ? findingText(pair.finding, a, b) : null,
        marks: { a: left(pair.a?.meter), b: left(pair.b?.meter) },
      })),
      sources: this.catalog.sources(category.sourceIds),
    }));
  });

  /** A verdict colour only where the indicator cites a better side (else the plain text colour). */
  protected tone(view: RowView): string {
    return view.row.indicator.direction ? (view.comparison?.tone ?? '') : '';
  }
}
