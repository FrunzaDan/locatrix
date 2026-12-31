import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ExampleText, LinkParams } from './example-cards';

/**
 * The example a tab is showing: its title and question, what to look for and its caveats, between the tab's controls
 * and its results. Once the reader has changed the view, a line says so and leads back to the example as written. Used
 * by Groups, Gaps, Neighbours, Stand-outs and Relations.
 */
@Component({
  selector: 'lx-example-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  templateUrl: './example-note.component.html',
  styleUrl: './example-note.component.scss',
})
export class ExampleNoteComponent {
  readonly example = input.required<ExampleText>();
  /** The tab's name in the heading's id (`<tab>-look-for-<example id>`). */
  readonly tab = input.required<string>();
  /** The heading's level: 4 in a tab that has a heading of its own above it. */
  readonly headingLevel = input<3 | 4>(3);

  /** The link back to the example, when the view is no longer exactly it. */
  readonly back = input<LinkParams | null>(null);

  protected readonly headingId = computed(() => `${this.tab()}-look-for-${this.example().id}`);
}
