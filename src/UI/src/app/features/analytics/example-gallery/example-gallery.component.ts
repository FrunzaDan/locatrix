import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ExamplesFoldDirective } from '../examples-fold.directive';
import { ExampleCard } from './example-cards';

/**
 * A tab's example questions (Gaps, ADR-0070; Neighbours, Stand-outs and Relations, ADR-0145): one card per example, a
 * link that sets the tab's keys as a shared link does (`queryParamsHandling: merge`, `replaceUrl`), the one the view is
 * marked `aria-current`. Native `<details>` (open at first; the cards drawn only while open) and links: Tab and Enter
 * reach and open every card. Choosing one, or Escape, closes the list. What is put inside the element (the Gaps tab's
 * theme filter) stands above the cards. The texts ask and point; values come from the data, credited by the panel.
 */
@Component({
  selector: 'lx-example-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExamplesFoldDirective, IconComponent, RouterLink],
  templateUrl: './example-gallery.component.html',
  styleUrl: './example-gallery.component.scss',
})
export class ExampleGalleryComponent {
  readonly cards = input.required<readonly ExampleCard[]>();
  /** The id of the example the view is; null: none. */
  readonly activeId = input<string | null>(null);

  /** Whether the gallery is open (the `<details>` state). */
  protected readonly open = signal(true);

  protected onToggle(event: Event): void {
    this.open.set((event.target as HTMLDetailsElement).open);
  }
}
