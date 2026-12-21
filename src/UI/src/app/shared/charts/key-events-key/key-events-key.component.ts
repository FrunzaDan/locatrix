import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { KeyEventsSetting } from '../../../core/stores/key-events';
import { IconComponent } from '../../ui/icon/icon.component';
import { eventText, PlacedEvent } from '../key-events';

/**
 * The key under a time chart of the country's key events on its axis (ADR-0093): a switch that shows or hides them on
 * every chart (on by default, remembered), then, while shown, each event's icon as drawn on the chart, its words with
 * its day, and its source linked. Nothing when no event falls on the chart's axis.
 */
@Component({
  selector: 'lx-key-events-key',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatSlideToggle],
  templateUrl: './key-events-key.component.html',
  styleUrl: './key-events-key.component.scss',
})
export class KeyEventsKeyComponent {
  /** The events on the chart's axis, shown or not. */
  readonly events = input.required<readonly PlacedEvent[]>();

  protected readonly setting = inject(KeyEventsSetting);
  protected readonly text = eventText;
}
