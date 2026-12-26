import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ExamplesFoldDirective } from '../examples-fold.directive';
import { cardsOfTheme, GapsCard, gapsThemes } from './gaps-templates';

/**
 * The Gaps tab's example questions (wave 21, ADR-0070), a small gallery like the correlation tabs': one card per
 * example, a link that sets the tab's keys as a shared link does (`queryParamsHandling: merge`, `replaceUrl`), the one
 * the view is marked `aria-current`. Native `<details>` (open at first; the cards drawn only while open) and links:
 * Tab and Enter reach and open every card. Choosing one closes the list. The texts ask and point; values come from the data, credited by the panel.
 */
@Component({
  selector: 'lx-gaps-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExamplesFoldDirective, IconComponent, RouterLink],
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

  /** Whether the gallery is open (the `<details>` state). */
  protected readonly open = signal(true);

  protected onToggle(event: Event): void {
    this.open.set((event.target as HTMLDetailsElement).open);
  }
}
