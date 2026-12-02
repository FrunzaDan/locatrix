import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SourceInfo } from '../../domain/models/catalog';

/** Required attribution lines for the data currently displayed (licence obligations). */
@Component({
  selector: 'lx-source-attribution',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (s of sources(); track s.id) {
      <span>
        {{ s.attribution }} ·
        <a [href]="s.licence.url" target="_blank" rel="noopener">{{ s.licence.name }}</a>
      </span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 16px;
      font-size: 12px;
      color: var(--lx-text-secondary);
    }
    a {
      color: inherit;
    }
  `,
})
export class SourceAttribution {
  readonly sources = input.required<readonly SourceInfo[]>();
}
