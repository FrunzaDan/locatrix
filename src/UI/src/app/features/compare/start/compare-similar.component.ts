import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { injectPeersLevel } from '../../../shared/analytics/peers-level';
import { PlacePickerComponent } from '../../../shared/geography/place-picker/place-picker.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { similarPlacesLink } from '../../../shared/url/app-links';

/**
 * The Compare page before a place is chosen: one place against the places most like it (ADR-0147). The place picked opens its own
 * page at that tab. Nothing where the country has no such places.
 */
@Component({
  selector: 'lx-compare-similar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PlacePickerComponent],
  template: `
    @if (levels().length > 0) {
      <section class="lx-card" aria-labelledby="compare-similar-title">
        <h2 id="compare-similar-title">
          <lx-icon class="lx-head-icon" name="scatter_plot" /><ng-container
            i18n="
              Heading of the way from the Compare page to one place's similar
              places@@similar.compare.heading"
            >Compare a place with the places like it</ng-container
          >
        </h2>
        <p
          class="lx-card-subtitle"
          i18n="
            Under the heading of the way from the Compare page to one place's similar
            places@@similar.compare.intro"
        >
          Pick one place. Its page opens beside the places most like it today.
        </p>
        <lx-place-picker
          testId="compare-similar-picker"
          label="A place"
          i18n-label="
            Label of the field that finds the place to set beside the ones like it, on the Compare
            page@@similar.compare.label"
          [levels]="levels()"
          (picked)="open($event)"
        />
      </section>
    }
  `,
})
export class CompareSimilarComponent {
  private readonly router = inject(Router);
  private readonly peersLevel = injectPeersLevel();
  protected readonly levels = computed(() => {
    const level = this.peersLevel();
    return level ? [level] : [];
  });

  protected open(id: string): void {
    const { commands, queryParams } = similarPlacesLink(id);
    void this.router.navigate([...commands], { queryParams });
  }
}
