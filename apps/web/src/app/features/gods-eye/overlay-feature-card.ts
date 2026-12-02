import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { OverlayFeature, OverlayInfo, SourceInfo } from '../../domain/models/catalog';
import { Icon } from '../../shared/ui/icon';
import { SourceAttribution } from '../../shared/ui/source-attribution';
import { StatusTag } from '../../shared/ui/status-tag';
import { overlayValueText } from '../../shared/util/overlay-format';

/** Everything an overlay publishes about one feature (a station, an earthquake), with its sources and notes. */
@Component({
  selector: 'lx-overlay-feature-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconButton, Icon, SourceAttribution, StatusTag],
  template: `
    <header>
      <div>
        <div class="level">{{ overlay().title }} · {{ overlay().period }}</div>
        <h2>{{ feature().properties.name }}</h2>
      </div>
      <button matIconButton type="button" aria-label="Close details" (click)="closed.emit()">
        <lx-icon name="close" />
      </button>
    </header>
    @if (overlay().status !== 'published') {
      <p><lx-status-tag [status]="overlay().status" /></p>
    }
    <dl>
      @for (row of rows(); track row.id) {
        <div>
          <dt>{{ row.name }}</dt>
          <dd [class.missing]="row.missing">
            @if (row.url) {
              <a [href]="row.url" target="_blank" rel="noopener">{{ row.text }}</a>
            } @else {
              {{ row.text }}
            }
          </dd>
        </div>
      }
    </dl>
    <section aria-label="About this layer">
      <p class="lx-muted">{{ overlay().description }}</p>
      @if (overlay().provenance.notes.length > 0) {
        <ul class="lx-muted">
          @for (note of overlay().provenance.notes; track note) {
            <li>{{ note }}</li>
          }
        </ul>
      }
      <lx-source-attribution [sources]="sources()" />
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
    }
    .level {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--lx-text-secondary);
    }
    h2 {
      margin: 2px 0 0;
      font-size: 20px;
    }
    p {
      margin: 0;
    }
    dl {
      margin: 0;
    }
    dl > div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 6px 0;
      border-bottom: 1px solid var(--lx-border);
      font-size: 13px;
    }
    dt {
      color: var(--lx-text-secondary);
    }
    dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
    }
    dd.missing {
      font-weight: 400;
      color: var(--lx-text-secondary);
    }
    section {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12px;
    }
    ul {
      margin: 0;
      padding-left: 18px;
    }
  `,
})
export class OverlayFeatureCard {
  readonly overlay = input.required<OverlayInfo>();
  readonly feature = input.required<OverlayFeature>();
  readonly sources = input.required<readonly SourceInfo[]>();
  readonly closed = output<void>();

  protected readonly rows = computed(() => {
    const overlay = this.overlay();
    const properties = this.feature().properties;
    return overlay.properties.map((p) => {
      const value = properties[p.id];
      const missing = value === null || value === undefined || value === '';
      const isUrl = p.kind === 'url' && typeof value === 'string' && /^https?:\/\//.test(value);
      return {
        id: p.id,
        name: p.name,
        text: isUrl ? 'Open' : overlayValueText(overlay, p, value),
        url: isUrl ? (value as string) : null,
        missing,
      };
    });
  });
}
