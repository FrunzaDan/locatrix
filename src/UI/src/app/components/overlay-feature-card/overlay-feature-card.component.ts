import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { OverlayFeature, OverlayInfo, SourceInfo } from '../../interfaces/catalog';
import { IconComponent } from '../icon/icon.component';
import { NewTabLinkComponent } from '../new-tab-link/new-tab-link.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { cardProperties, overlayValueText } from '../../utils/overlay-format';
import { BAND_STYLE, bandOf } from '../../utils/value-bands';
import { themedColor } from '../../utils/palette';
import { COLOR_THEME } from '../../services/theme.service';

/** The text of a link property's link. */
const OPEN = $localize`:Text of a link in a map feature's details card (opens the source's page)@@maps.overlayFeatureCard.open:Open`;

/** Everything an overlay publishes about one feature (a station, an earthquake), with its sources and notes. */
@Component({
  selector: 'lx-overlay-feature-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NewTabLinkComponent,
    MatIconButton,
    IconComponent,
    SourceAttributionComponent,
    StatusTagComponent,
  ],
  templateUrl: './overlay-feature-card.component.html',
  styleUrl: './overlay-feature-card.component.scss',
})
export class OverlayFeatureCardComponent {
  /** The theme drawn (D12): band icons in the colour the map draws. */
  private readonly theme = inject(COLOR_THEME);

  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }

  readonly overlay = input.required<OverlayInfo>();
  readonly feature = input.required<OverlayFeature>();
  readonly sources = input.required<readonly SourceInfo[]>();
  readonly closed = output<void>();

  protected readonly rows = computed(() => {
    const overlay = this.overlay();
    const properties = this.feature().properties;
    return cardProperties(overlay, properties).map((p) => {
      const value = properties[p.id];
      const missing = value === null || value === undefined || value === '';
      const isUrl = p.kind === 'url' && typeof value === 'string' && /^https?:\/\//.test(value);
      return {
        id: p.id,
        name: p.name,
        text: isUrl ? OPEN : overlayValueText(overlay, p, value),
        url: isUrl ? (value as string) : null,
        missing,
        band:
          p.bands && typeof value === 'number'
            ? (({ rating, label }) => ({ label, ...BAND_STYLE[rating] }))(bandOf(p.bands, value))
            : null,
      };
    });
  });
}
