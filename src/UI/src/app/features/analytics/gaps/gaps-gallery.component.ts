import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ExampleGalleryComponent } from '../example-gallery/example-gallery.component';
import { cardsOfTheme, GapsCard, gapsThemes } from './gaps-templates';

/**
 * The Gaps tab's example questions (wave 21, ADR-0070): the shared gallery (`example-gallery/`) with a filter by theme
 * above its cards.
 */
@Component({
  selector: 'lx-gaps-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExampleGalleryComponent, IconComponent],
  templateUrl: './gaps-gallery.component.html',
  styleUrl: './gaps-gallery.component.scss',
})
export class GapsGalleryComponent {
  readonly cards = input.required<readonly GapsCard[]>();
  /** The id of the example the view is; null: none. */
  readonly activeId = input<string | null>(null);

  /** The theme filter (a category id of the examples); null: every example. The panel keeps it in the URL (`gtheme`). */
  readonly theme = model<string | null>(null);

  /** The categories the examples use, with their counts: no id is listed here. */
  protected readonly themes = computed(() => gapsThemes(this.cards()));
  protected readonly shown = computed(() => cardsOfTheme(this.cards(), this.theme()));

  protected pickTheme(id: string): void {
    this.theme.set(this.theme() === id ? null : id);
  }
}
