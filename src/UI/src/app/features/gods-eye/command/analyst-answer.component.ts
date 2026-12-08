import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ShowOnMap } from './analyst-answer';
import { AnalystState } from './gods-eye-analyst';

/**
 * The answer card of the command box (wave C, ADR-0075): the answer in a sentence, its numbers, notes (what was left
 * out, how a distance was measured), "Computed in the browser from …" for a computation, the source chip and "Show on
 * map". While the data loads, a spinner (still under reduced motion). The box's polite region says the sentence once.
 */
@Component({
  selector: 'lx-analyst-answer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, IconComponent, SourceChipComponent],
  templateUrl: './analyst-answer.component.html',
  styleUrl: './analyst-answer.component.scss',
})
export class AnalystAnswerComponent {
  readonly state = input.required<AnalystState>();
  readonly show = output<ShowOnMap>();
}
