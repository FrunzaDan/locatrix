import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { placeLink } from '../../shared/url/app-links';
import { PlacePreviewDirective } from '../../shared/place-preview/place-preview.directive';

/** One place on the way down from the country. */
export interface Crumb {
  readonly id: string;
  readonly name: string;
}

/**
 * Where a place lies: country › region › county › the place itself (UX wave, agent P). Each ancestor links to its
 * page (`placeLink`); the place is the current page. The trail comes from the geography, so no level is named here.
 * On a narrow screen only the parent is left, with an arrow back to it.
 */
@Component({
  selector: 'lx-place-breadcrumbs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlacePreviewDirective, RouterLink],
  templateUrl: './place-breadcrumbs.component.html',
  styleUrl: './place-breadcrumbs.component.scss',
})
export class PlaceBreadcrumbsComponent {
  /** The ancestors, outermost first (the country), the parent last. */
  readonly trail = input.required<readonly Crumb[]>();
  /** The place's own name, the last crumb. */
  readonly current = input.required<string>();
  readonly label = input.required<string>();

  protected readonly link = placeLink;
}
