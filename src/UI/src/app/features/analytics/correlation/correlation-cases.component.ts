import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { GalleryExample } from './correlation-gallery.component';
import { themeIcon } from './correlation-icons';
import { CorrelationExamples } from './correlation-examples.service';

/**
 * Stepping through the example questions (Previous/Next/Surprise me in the gallery's filtered list, the position said
 * politely) and the box of the case shown ("What to look for", its caveats), which slides in the direction of travel.
 * Reads the panel's {@link CorrelationExamples}.
 */
@Component({
  selector: 'lx-correlation-cases',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, IconComponent],
  templateUrl: './correlation-cases.component.html',
  styleUrl: './correlation-cases.component.scss',
})
export class CorrelationCasesComponent {
  private readonly cases = inject(CorrelationExamples);

  protected readonly examples = this.cases.examples;
  protected readonly previousExample = this.cases.previousExample;
  protected readonly nextExample = this.cases.nextExample;
  protected readonly stepperText = this.cases.stepperText;
  protected readonly canSurprise = this.cases.canSurprise;
  protected readonly caseTravel = this.cases.caseTravel;
  protected readonly caseList = this.cases.caseList;
  /** The case's icon (UX wave 2). */
  protected readonly themeIcon = themeIcon;

  protected openExample(example: GalleryExample | null): void {
    this.cases.openExample(example);
  }

  protected surprise(): void {
    this.cases.surprise();
  }
}
