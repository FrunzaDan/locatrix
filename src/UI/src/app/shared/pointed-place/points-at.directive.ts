import { Directive, inject, input, OnDestroy } from '@angular/core';
import { PointedPlace } from './pointed-place.service';

/**
 * `<tr [lxPointsAt]="row.id">`: a row, bar or link about one place. While the pointer is on it or it holds focus, the
 * place is lit in every view of the page; while another view points at the place, this carries `lx-pointed`
 * (styles.scss). Does nothing on a page without a {@link PointedPlace}. For the eye only: it says nothing the row does not.
 */
@Directive({
  selector: '[lxPointsAt]',
  host: {
    '[class.lx-pointed]': '!!pointed && pointed.id() === lxPointsAt()',
    '(mouseenter)': 'point(lxPointsAt())',
    '(mouseleave)': 'point(null)',
    '(focusin)': 'point(lxPointsAt())',
    '(focusout)': 'point(null)',
  },
})
export class PointsAtDirective implements OnDestroy {
  readonly lxPointsAt = input.required<string>();
  protected readonly pointed = inject(PointedPlace, { optional: true });

  protected point(id: string | null): void {
    this.pointed?.point(this, id);
  }

  ngOnDestroy(): void {
    this.point(null);
  }
}
